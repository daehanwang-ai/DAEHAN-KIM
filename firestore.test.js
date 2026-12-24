const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";

const OWNER_UID = "owner_daehan";
const OWNER_EMAIL = "daehanwang@gmail.com";

const COMASTER_UID = "comaster_01";
const COMASTER_EMAIL = "comaster@semex.com";

const CAFETERIA_ADMIN_UID = "admin_cafeteria";
const CAFETERIA_ADMIN_EMAIL = "comedor-admin@semex.com";

const HR_ADMIN_UID = "admin_hr";
const HR_ADMIN_EMAIL = "hr-admin@semex.com";

const EMP_ALICE_UID = "emp_alice";
const EMP_ALICE_EMAIL = "alice@semex.com";

const EMP_BOB_UID = "emp_bob";
const EMP_BOB_EMAIL = "bob@semex.com";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

function authedDb(uid, email, emailVerified = true) {
  return testEnv
    .authenticatedContext(uid, { email, email_verified: emailVerified })
    .firestore();
}

function ts(db) {
  return db.app.firebase.firestore.FieldValue.serverTimestamp();
}

function buildChannel(db, overrides = {}) {
  const now = ts(db);
  return {
    createdBy: OWNER_UID,
    code: "cafeteria",
    name: "Comedor",
    subtitle: "Menú diario, calidad de alimentos y servicio",
    iconKey: "cafeteria",
    accentHex: "#F47230",
    managerName: "Administración de Comedor",
    managerEmail: "comedor-voc@semex.com",
    subCategories: ["Sabor/Cocción", "Higiene/Limpieza", "Servicio/Rapidez"],
    sortOrder: 1,
    builtIn: true,
    active: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function buildTicket(db, uid, email, overrides = {}) {
  const now = ts(db);
  return {
    userId: uid,
    channelId: "cafeteria",
    channelName: "Comedor",
    subCategory: "Sabor/Cocción",
    title: "Sopa fría en turno comida",
    content: "La sopa de hoy estaba tibia en la barra principal.",
    locationOrMeta: "Línea 1",
    mealType: "LUNCH",
    rating: 3,
    urgency: "NORMAL",
    status: "SUBMITTED",
    anonymousRequested: false,
    authorName: "Alice",
    authorEmail: email,
    managerName: "Administración de Comedor",
    managerEmail: "comedor-voc@semex.com",
    emailNotified: false,
    commentCount: 0,
    hasPhoto: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

// Cada VOC se envía junto con voc_limits/{uid} en el mismo lote (límite: 1 por persona y día).
function submitVoc(db, uid, ticketId, ticket, extra = () => {}) {
  const batch = db.batch();
  const ticketRef = db.collection("voc_tickets").doc(ticketId);
  batch.set(ticketRef, ticket);
  batch.set(db.collection("voc_limits").doc(uid), {
    userId: uid,
    lastTicketId: ticketId,
    lastVocAt: ts(db),
  });
  extra(batch, ticketRef);
  return batch.commit();
}

function areaAdminDoc(db, email, displayName, channelIds) {
  return {
    email,
    displayName,
    channelIds,
    active: true,
    createdBy: OWNER_UID,
    createdAt: ts(db),
    updatedAt: ts(db),
  };
}

// Áreas Comedor / Transporte y un administrador de Comedor, creados por el propietario.
async function seedAreas() {
  const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL, true);
  await assertSucceeds(ownerDb.collection("channels").doc("cafeteria").set(buildChannel(ownerDb)));
  await assertSucceeds(
    ownerDb.collection("channels").doc("commuter_bus").set(
      buildChannel(ownerDb, {
        code: "commuter_bus",
        name: "Transporte de personal",
        iconKey: "bus",
        managerEmail: "transporte-voc@semex.com",
      })
    )
  );
  await assertSucceeds(
    ownerDb
      .collection("admins")
      .doc(CAFETERIA_ADMIN_EMAIL)
      .set(areaAdminDoc(ownerDb, CAFETERIA_ADMIN_EMAIL, "Jefe Comedor", ["cafeteria"]))
  );
  return ownerDb;
}

function setAccessCode(db, uid, code) {
  const batch = db.batch();
  batch.set(db.collection("config").doc("enrollment"), { code, updatedBy: uid, updatedAt: ts(db) });
  batch.set(db.collection("config").doc("public"), {
    enrollmentRequired: true,
    enrollmentSince: ts(db),
    updatedBy: uid,
  });
  return batch.commit();
}

function joinWithCode(db, uid, code) {
  return db.collection("members").doc(uid).set({ userId: uid, code, joinedAt: ts(db) });
}

test("config/access: only Owner edits co-masters (max 3, no owner); Co-master reads but cannot edit", async () => {
  const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL, true);
  const coMasterDb = authedDb(COMASTER_UID, COMASTER_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, true);

  // Employee cannot write or read config/access
  await assertFails(aliceDb.collection("config").doc("access").get());
  await assertFails(
    aliceDb.collection("config").doc("access").set({
      masterEmails: [EMP_ALICE_EMAIL],
      updatedBy: EMP_ALICE_UID,
      updatedAt: ts(aliceDb),
    })
  );

  // Owner cannot include own email or >3 co-masters
  await assertFails(
    ownerDb.collection("config").doc("access").set({
      masterEmails: [OWNER_EMAIL],
      updatedBy: OWNER_UID,
      updatedAt: ts(ownerDb),
    })
  );
  await assertFails(
    ownerDb.collection("config").doc("access").set({
      masterEmails: ["a@s.com", "b@s.com", "c@s.com", "d@s.com"],
      updatedBy: OWNER_UID,
      updatedAt: ts(ownerDb),
    })
  );

  // Owner adds co-master
  await assertSucceeds(
    ownerDb.collection("config").doc("access").set({
      masterEmails: [COMASTER_EMAIL],
      updatedBy: OWNER_UID,
      updatedAt: ts(ownerDb),
    })
  );

  // Co-master can read config/access, CANNOT edit or delete it
  await assertSucceeds(coMasterDb.collection("config").doc("access").get());
  await assertFails(
    coMasterDb.collection("config").doc("access").update({
      masterEmails: [COMASTER_EMAIL, "other@semex.com"],
      updatedBy: COMASTER_UID,
      updatedAt: ts(coMasterDb),
    })
  );
  await assertFails(coMasterDb.collection("config").doc("access").delete());
});

test("RBAC v2.0: Area admins see ONLY their assigned channels; Employees see ONLY own VOC; True anonymity enforced", async () => {
  const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL, true);
  const cafAdminDb = authedDb(CAFETERIA_ADMIN_UID, CAFETERIA_ADMIN_EMAIL, true);
  const hrAdminDb = authedDb(HR_ADMIN_UID, HR_ADMIN_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, true);
  const bobDb = authedDb(EMP_BOB_UID, EMP_BOB_EMAIL, true);

  // Owner creates Comedor & RH channels
  await assertSucceeds(ownerDb.collection("channels").doc("cafeteria").set(buildChannel(ownerDb)));
  await assertSucceeds(
    ownerDb.collection("channels").doc("labor_payroll").set(
      buildChannel(ownerDb, {
        code: "labor_payroll",
        name: "Relaciones laborales y nómina",
        iconKey: "payroll",
        managerEmail: "rh-nomina@semex.com",
      })
    )
  );

  // Owner registers area admins
  await assertSucceeds(
    ownerDb.collection("admins").doc(CAFETERIA_ADMIN_EMAIL).set({
      email: CAFETERIA_ADMIN_EMAIL,
      displayName: "Jefe Comedor",
      channelIds: ["cafeteria"],
      active: true,
      createdBy: OWNER_UID,
      createdAt: ts(ownerDb),
      updatedAt: ts(ownerDb),
    })
  );
  await assertSucceeds(
    ownerDb.collection("admins").doc(HR_ADMIN_EMAIL).set({
      email: HR_ADMIN_EMAIL,
      displayName: "Jefe RH",
      channelIds: ["labor_payroll"],
      active: true,
      createdBy: OWNER_UID,
      createdAt: ts(ownerDb),
      updatedAt: ts(ownerDb),
    })
  );

  // Area admin reads own admin doc, cannot read other's or list all
  await assertSucceeds(cafAdminDb.collection("admins").doc(CAFETERIA_ADMIN_EMAIL).get());
  await assertFails(cafAdminDb.collection("admins").doc(HR_ADMIN_EMAIL).get());
  await assertFails(cafAdminDb.collection("admins").get());

  // Non-master channel list must filter active == true
  await assertSucceeds(aliceDb.collection("channels").where("active", "==", true).get());
  await assertFails(aliceDb.collection("channels").get());

  // True anonymity: anonymousRequested == true MUST have authorName == 'Anónimo' & authorEmail == ''
  await assertFails(
    submitVoc(
      aliceDb,
      EMP_ALICE_UID,
      "bad_anon",
      buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL, {
        anonymousRequested: true,
        authorName: "Alice",
        authorEmail: EMP_ALICE_EMAIL,
      })
    )
  );
  await assertSucceeds(
    submitVoc(
      aliceDb,
      EMP_ALICE_UID,
      "voc_caf_anon",
      buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL, {
        anonymousRequested: true,
        authorName: "Anónimo",
        authorEmail: "",
      })
    )
  );

  // Bob submits RH ticket
  await assertSucceeds(
    submitVoc(
      bobDb,
      EMP_BOB_UID,
      "voc_hr_1",
      buildTicket(bobDb, EMP_BOB_UID, EMP_BOB_EMAIL, {
        channelId: "labor_payroll",
        channelName: "Relaciones laborales y nómina",
        subCategory: "Nómina/Pagos",
        mealType: "NONE",
        rating: 0,
      })
    )
  );

  // Cafeteria admin sees cafeteria VOCs, CANNOT see RH VOCs
  await assertSucceeds(cafAdminDb.collection("voc_tickets").where("channelId", "==", "cafeteria").get());
  await assertFails(cafAdminDb.collection("voc_tickets").doc("voc_hr_1").get());

  // HR admin sees RH VOCs, CANNOT see cafeteria VOCs
  await assertSucceeds(hrAdminDb.collection("voc_tickets").where("channelId", "==", "labor_payroll").get());
  await assertFails(hrAdminDb.collection("voc_tickets").doc("voc_caf_anon").get());

  // Alice sees ONLY her own ticket, CANNOT see Bob's
  await assertSucceeds(aliceDb.collection("voc_tickets").where("userId", "==", EMP_ALICE_UID).get());
  await assertFails(aliceDb.collection("voc_tickets").doc("voc_hr_1").get());
});

test("Atomic photo attachment batch, admin-only comment transaction, and RESOLVED status lock", async () => {
  const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL, true);
  const cafAdminDb = authedDb(CAFETERIA_ADMIN_UID, CAFETERIA_ADMIN_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, true);

  await assertSucceeds(ownerDb.collection("channels").doc("cafeteria").set(buildChannel(ownerDb)));
  await assertSucceeds(
    ownerDb.collection("admins").doc(CAFETERIA_ADMIN_EMAIL).set({
      email: CAFETERIA_ADMIN_EMAIL,
      displayName: "Jefe Comedor",
      channelIds: ["cafeteria"],
      active: true,
      createdBy: OWNER_UID,
      createdAt: ts(ownerDb),
      updatedAt: ts(ownerDb),
    })
  );

  // Create ticket + photo attachment atomically in same batch
  await assertSucceeds(
    submitVoc(
      aliceDb,
      EMP_ALICE_UID,
      "voc_with_photo",
      buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL, {
        hasPhoto: true,
        anonymousRequested: true,
        authorName: "Anónimo",
        authorEmail: "",
      }),
      (batch, ticketRef) =>
        batch.set(ticketRef.collection("attachments").doc("photo"), {
          userId: EMP_ALICE_UID,
          mime: "image/jpeg",
          data: "/9j/4AAQSkZJRgABAQAAAQABAAD/",
          width: 640,
          height: 480,
          createdAt: ts(aliceDb),
        })
    )
  );

  // Author and cafeteria admin can read photo
  await assertSucceeds(aliceDb.collection("voc_tickets").doc("voc_with_photo").collection("attachments").doc("photo").get());
  await assertSucceeds(cafAdminDb.collection("voc_tickets").doc("voc_with_photo").collection("attachments").doc("photo").get());

  // Employee CANNOT post comments
  await assertFails(
    aliceDb.collection("voc_tickets").doc("voc_with_photo").collection("comments").doc("c_emp").set({
      userId: EMP_ALICE_UID,
      ticketId: "voc_with_photo",
      ticketAuthorId: EMP_ALICE_UID,
      channelId: "cafeteria",
      authorName: "Alice",
      authorRole: "MANAGER",
      content: "Intento de comentario de empleado",
      managerEmail: "comedor-voc@semex.com",
      emailNotified: false,
      createdAt: ts(aliceDb),
    })
  );

  // Cafeteria admin replies in transaction (+1 commentCount & firstReplyAt)
  await assertSucceeds(
    cafAdminDb.runTransaction(async (tx) => {
      const tRef = cafAdminDb.collection("voc_tickets").doc("voc_with_photo");
      const snap = await tx.get(tRef);
      const cRef = tRef.collection("comments").doc("c_mgr_1");
      tx.set(cRef, {
        userId: CAFETERIA_ADMIN_UID,
        ticketId: "voc_with_photo",
        ticketAuthorId: EMP_ALICE_UID,
        channelId: "cafeteria",
        authorName: "Jefe Comedor",
        authorRole: "MANAGER",
        content: "Gracias por tu VOC. Ya lo recibimos y lo estamos revisando.",
        managerEmail: "comedor-voc@semex.com",
        emailNotified: false,
        createdAt: ts(cafAdminDb),
      });
      tx.update(tRef, {
        commentCount: snap.data().commentCount + 1,
        firstReplyAt: ts(cafAdminDb),
        updatedAt: ts(cafAdminDb),
      });
    })
  );

  // Author reads official reply
  await assertSucceeds(
    aliceDb.collection("voc_tickets").doc("voc_with_photo").collection("comments").get()
  );

  // Cafeteria admin marks RESOLVED, then is LOCKED from reopening
  await assertSucceeds(
    cafAdminDb.collection("voc_tickets").doc("voc_with_photo").update({
      status: "RESOLVED",
      updatedAt: ts(cafAdminDb),
    })
  );
  await assertFails(
    cafAdminDb.collection("voc_tickets").doc("voc_with_photo").update({
      status: "IN_REVIEW",
      updatedAt: ts(cafAdminDb),
    })
  );

  // Master (Owner) CAN reopen and CAN delete
  await assertSucceeds(
    ownerDb.collection("voc_tickets").doc("voc_with_photo").update({
      status: "IN_REVIEW",
      updatedAt: ts(ownerDb),
    })
  );
  await assertFails(cafAdminDb.collection("voc_tickets").doc("voc_with_photo").delete());
  await assertSucceeds(ownerDb.collection("voc_tickets").doc("voc_with_photo").delete());
});

test("Cafeteria menus: only Comedor admin / Master manages; HR admin blocked; 1 rating per user in batch", async () => {
  const ownerDb = authedDb(OWNER_UID, OWNER_EMAIL, true);
  const cafAdminDb = authedDb(CAFETERIA_ADMIN_UID, CAFETERIA_ADMIN_EMAIL, true);
  const hrAdminDb = authedDb(HR_ADMIN_UID, HR_ADMIN_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, true);

  await assertSucceeds(
    ownerDb.collection("admins").doc(CAFETERIA_ADMIN_EMAIL).set({
      email: CAFETERIA_ADMIN_EMAIL,
      displayName: "Jefe Comedor",
      channelIds: ["cafeteria"],
      active: true,
      createdBy: OWNER_UID,
      createdAt: ts(ownerDb),
      updatedAt: ts(ownerDb),
    })
  );
  await assertSucceeds(
    ownerDb.collection("admins").doc(HR_ADMIN_EMAIL).set({
      email: HR_ADMIN_EMAIL,
      displayName: "Jefe RH",
      channelIds: ["labor_payroll"],
      active: true,
      createdBy: OWNER_UID,
      createdAt: ts(ownerDb),
      updatedAt: ts(ownerDb),
    })
  );

  const menuDoc = (db, uid) => ({
    userId: uid,
    visibility: "company",
    dateLabel: "2026-12-06",
    mealType: "LUNCH",
    mainDish: "Milanesa de pollo",
    subMenu1: "Crema de elote",
    subMenu2: "Ensalada fresca",
    sideDishes: "Arroz, frijoles, agua de jamaica",
    ratingSum: 0,
    ratingCount: 0,
    createdAt: ts(db),
    updatedAt: ts(db),
  });

  // HR admin CANNOT create menu
  await assertFails(hrAdminDb.collection("cafeteria_menus").doc("m_hr").set(menuDoc(hrAdminDb, HR_ADMIN_UID)));

  // Cafeteria admin CAN create LUNCH menu
  await assertSucceeds(cafAdminDb.collection("cafeteria_menus").doc("m1").set(menuDoc(cafAdminDb, CAFETERIA_ADMIN_UID)));

  // Legacy BREAKFAST mealType is rejected
  await assertFails(
    cafAdminDb.collection("cafeteria_menus").doc("m_bad").set({
      ...menuDoc(cafAdminDb, CAFETERIA_ADMIN_UID),
      mealType: "BREAKFAST",
    })
  );

  // Alice rates menu once atomically in batch (ratings/{uid} + ratingSum/ratingCount)
  const menuRef = aliceDb.collection("cafeteria_menus").doc("m1");
  const ratingRef = menuRef.collection("ratings").doc(EMP_ALICE_UID);
  const b1 = aliceDb.batch();
  b1.set(ratingRef, {
    userId: EMP_ALICE_UID,
    stars: 5,
    createdAt: ts(aliceDb),
  });
  b1.update(menuRef, {
    ratingSum: 5,
    ratingCount: 1,
    updatedAt: ts(aliceDb),
  });
  await assertSucceeds(b1.commit());

  // Second rating by Alice MUST fail (already exists)
  const b2 = aliceDb.batch();
  b2.set(ratingRef, {
    userId: EMP_ALICE_UID,
    stars: 4,
    createdAt: ts(aliceDb),
  });
  b2.update(menuRef, {
    ratingSum: 9,
    ratingCount: 2,
    updatedAt: ts(aliceDb),
  });
  await assertFails(b2.commit());
});

test("Código de acceso: sin código la app queda abierta; con código solo entran empleados registrados", async () => {
  const ownerDb = await seedAreas();
  const cafAdminDb = authedDb(CAFETERIA_ADMIN_UID, CAFETERIA_ADMIN_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, false);
  const bobDb = authedDb(EMP_BOB_UID, EMP_BOB_EMAIL, false);
  const activeChannels = (db) => db.collection("channels").where("active", "==", true).get();
  const menus = (db) => db.collection("cafeteria_menus").get();

  // Mientras el Master no defina un código, cualquier cuenta con sesión puede usar la app
  await assertSucceeds(activeChannels(aliceDb));

  // Solo un Master define el código, y el aviso público debe coincidir con la realidad
  await assertFails(setAccessCode(aliceDb, EMP_ALICE_UID, "SEMEX-2027"));
  await assertFails(setAccessCode(cafAdminDb, CAFETERIA_ADMIN_UID, "SEMEX-2027"));
  await assertFails(setAccessCode(ownerDb, OWNER_UID, "abc"));
  await assertFails(
    ownerDb.collection("config").doc("public").set({
      enrollmentRequired: true,
      enrollmentSince: ts(ownerDb),
      updatedBy: OWNER_UID,
    })
  );
  await assertSucceeds(setAccessCode(ownerDb, OWNER_UID, "SEMEX-2027"));

  // El empleado sabe que se pide un código, pero no puede leerlo
  await assertSucceeds(aliceDb.collection("config").doc("public").get());
  await assertFails(aliceDb.collection("config").doc("enrollment").get());

  // Sin registro no ve áreas ni menús y no puede enviar VOC
  await assertFails(activeChannels(aliceDb));
  await assertFails(menus(aliceDb));
  await assertFails(
    submitVoc(aliceDb, EMP_ALICE_UID, "sin_registro", buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL))
  );

  // Código incorrecto o registro a nombre de otro: rechazado. Código correcto: entra
  await assertFails(joinWithCode(aliceDb, EMP_ALICE_UID, "SEMEX-2026"));
  await assertFails(joinWithCode(aliceDb, EMP_BOB_UID, "SEMEX-2027"));
  await assertSucceeds(joinWithCode(aliceDb, EMP_ALICE_UID, "SEMEX-2027"));
  await assertSucceeds(activeChannels(aliceDb));
  await assertSucceeds(menus(aliceDb));
  await assertSucceeds(
    submitVoc(aliceDb, EMP_ALICE_UID, "con_registro", buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL))
  );

  // Master y administrador de área entran sin código (evita que el propietario se quede fuera)
  await assertSucceeds(ownerDb.collection("channels").get());
  await assertSucceeds(activeChannels(cafAdminDb));

  // Al cambiar el código, los registros anteriores dejan de valer hasta escribir el nuevo
  await assertSucceeds(setAccessCode(ownerDb, OWNER_UID, "PLANTA-QRO-7"));
  await assertFails(activeChannels(aliceDb));
  await assertFails(joinWithCode(bobDb, EMP_BOB_UID, "SEMEX-2027"));
  await assertSucceeds(joinWithCode(aliceDb, EMP_ALICE_UID, "PLANTA-QRO-7"));
  await assertSucceeds(activeChannels(aliceDb));

  // Al quitar el código vuelve el acceso abierto; quitarlo exige actualizar el aviso público a la vez
  const removeCode = (db, uid, enrollmentRequired) => {
    const batch = db.batch();
    batch.delete(db.collection("config").doc("enrollment"));
    batch.set(db.collection("config").doc("public"), { enrollmentRequired, enrollmentSince: ts(db), updatedBy: uid });
    return batch.commit();
  };
  await assertFails(removeCode(aliceDb, EMP_ALICE_UID, false));
  await assertFails(removeCode(ownerDb, OWNER_UID, true));
  await assertFails(ownerDb.collection("config").doc("enrollment").delete());
  await assertSucceeds(removeCode(ownerDb, OWNER_UID, false));
  await assertSucceeds(activeChannels(bobDb));
});

test("Límite: 1 VOC por persona y día (hora de Querétaro), aplicado en el servidor", async () => {
  await seedAreas();
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, false);
  const ticket = () => buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL);
  const limitRef = aliceDb.collection("voc_limits").doc(EMP_ALICE_UID);
  const seedLastVoc = (date) =>
    testEnv.withSecurityRulesDisabled((ctx) =>
      ctx.firestore().collection("voc_limits").doc(EMP_ALICE_UID).set({
        userId: EMP_ALICE_UID,
        lastTicketId: "anterior",
        lastVocAt: date,
      })
    );

  // Un VOC sin su registro de límite se rechaza (así no se puede saltar desde una app modificada)
  await assertFails(aliceDb.collection("voc_tickets").doc("sin_limite").set(ticket()));

  // Dos VOC en un mismo lote con un solo registro de límite: rechazado
  await assertFails(
    submitVoc(aliceDb, EMP_ALICE_UID, "lote_1", ticket(), (batch) =>
      batch.set(aliceDb.collection("voc_tickets").doc("lote_2"), ticket())
    )
  );

  // Primer VOC del día: aceptado. Segundo del mismo día: rechazado, también en otra área
  await assertSucceeds(submitVoc(aliceDb, EMP_ALICE_UID, "voc_1", ticket()));
  await assertFails(submitVoc(aliceDb, EMP_ALICE_UID, "voc_2", ticket()));
  await assertFails(
    submitVoc(aliceDb, EMP_ALICE_UID, "voc_2", {
      ...ticket(),
      channelId: "commuter_bus",
      channelName: "Transporte de personal",
    })
  );

  // No se puede borrar ni mover el registro para liberar otro envío
  await assertFails(limitRef.delete());
  await assertFails(limitRef.set({ userId: EMP_ALICE_UID, lastTicketId: "voc_9", lastVocAt: ts(aliceDb) }));

  // El día cambia a medianoche de Querétaro (UTC-6), no a medianoche UTC
  const localMidnight = new Date(Date.now() - 6 * 3600 * 1000);
  localMidnight.setUTCHours(6, 0, 0, 0);
  await seedLastVoc(localMidnight);
  await assertFails(submitVoc(aliceDb, EMP_ALICE_UID, "mismo_dia", ticket()));
  await seedLastVoc(new Date(localMidnight.getTime() - 1000));
  await assertSucceeds(submitVoc(aliceDb, EMP_ALICE_UID, "dia_siguiente", ticket()));
});

test("Avisos: solo Masters publican; cada administrador lee únicamente los de sus áreas", async () => {
  const ownerDb = await seedAreas();
  const cafAdminDb = authedDb(CAFETERIA_ADMIN_UID, CAFETERIA_ADMIN_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, true);
  const notice = (db, uid, overrides = {}) => ({
    groupId: "g1",
    channelId: "cafeteria",
    channelName: "Comedor",
    title: "Auditoría de higiene el lunes",
    body: "Favor de tener lista la bitácora de temperaturas.",
    linkUrl: "",
    createdBy: uid,
    authorName: "Administración",
    createdAt: ts(db),
    ...overrides,
  });
  const notices = (db) => db.collection("notices");

  await assertSucceeds(notices(ownerDb).doc("n_caf").set(notice(ownerDb, OWNER_UID)));
  await assertSucceeds(
    notices(ownerDb)
      .doc("n_bus")
      .set(notice(ownerDb, OWNER_UID, { channelId: "commuter_bus", channelName: "Transporte de personal" }))
  );
  await assertFails(notices(ownerDb).doc("n_http").set(notice(ownerDb, OWNER_UID, { linkUrl: "http://x.com/a.pdf" })));
  await assertFails(notices(ownerDb).doc("n_vacio").set(notice(ownerDb, OWNER_UID, { title: "" })));

  // El administrador de Comedor no publica avisos y solo consulta los suyos
  await assertFails(notices(cafAdminDb).doc("n_x").set(notice(cafAdminDb, CAFETERIA_ADMIN_UID)));
  await assertSucceeds(notices(cafAdminDb).where("channelId", "==", "cafeteria").get());
  await assertFails(notices(cafAdminDb).where("channelId", "==", "commuter_bus").get());
  await assertFails(notices(cafAdminDb).doc("n_bus").get());
  await assertFails(notices(cafAdminDb).doc("n_caf").delete());

  // Un empleado no ve avisos internos
  await assertFails(notices(aliceDb).where("channelId", "==", "cafeteria").get());

  // El Master ve todos y puede retirarlos
  await assertSucceeds(notices(ownerDb).get());
  await assertSucceeds(notices(ownerDb).doc("n_caf").delete());
});

test("Publicaciones: cada área publica imagen o enlace para los empleados, solo en su propia área", async () => {
  const ownerDb = await seedAreas();
  const cafAdminDb = authedDb(CAFETERIA_ADMIN_UID, CAFETERIA_ADMIN_EMAIL, true);
  const aliceDb = authedDb(EMP_ALICE_UID, EMP_ALICE_EMAIL, true);
  const posts = (db) => db.collection("area_posts");
  const post = (db, uid, overrides = {}) => ({
    channelId: "cafeteria",
    channelName: "Comedor",
    title: "Menú de la semana 53",
    body: "",
    linkUrl: "",
    hasImage: true,
    createdBy: uid,
    authorName: "Jefe Comedor",
    createdAt: ts(db),
    ...overrides,
  });
  const image = (db, uid, overrides = {}) => ({
    mime: "image/jpeg",
    data: "/9j/4AAQSkZJRgABAQAAAQABAAD/",
    width: 1200,
    height: 1600,
    createdBy: uid,
    createdAt: ts(db),
    ...overrides,
  });
  const publish = (db, id, postData, imageData) => {
    const batch = db.batch();
    batch.set(posts(db).doc(id), postData);
    if (imageData) batch.set(posts(db).doc(id).collection("attachments").doc("image"), imageData);
    return batch.commit();
  };

  // Comedor publica su menú en JPG; cualquier empleado lo ve
  await assertSucceeds(
    publish(cafAdminDb, "menu_53", post(cafAdminDb, CAFETERIA_ADMIN_UID), image(cafAdminDb, CAFETERIA_ADMIN_UID))
  );
  await assertSucceeds(posts(aliceDb).orderBy("createdAt", "desc").limit(20).get());
  await assertSucceeds(posts(aliceDb).doc("menu_53").collection("attachments").doc("image").get());

  // Anunciar imagen sin adjuntarla, adjuntarla sin anunciarla o publicar vacío: rechazado
  await assertFails(publish(cafAdminDb, "sin_imagen", post(cafAdminDb, CAFETERIA_ADMIN_UID)));
  await assertFails(
    publish(
      cafAdminDb,
      "imagen_oculta",
      post(cafAdminDb, CAFETERIA_ADMIN_UID, { hasImage: false, body: "Texto" }),
      image(cafAdminDb, CAFETERIA_ADMIN_UID)
    )
  );
  await assertFails(publish(cafAdminDb, "vacio", post(cafAdminDb, CAFETERIA_ADMIN_UID, { hasImage: false })));

  // Transporte publica un enlace PDF (https obligatorio); Comedor no puede publicar por Transporte
  const busPdf = (db, uid, overrides = {}) =>
    post(db, uid, {
      channelId: "commuter_bus",
      channelName: "Transporte de personal",
      title: "Rutas y horarios enero",
      hasImage: false,
      linkUrl: "https://drive.google.com/file/d/abc/view",
      ...overrides,
    });
  await assertSucceeds(publish(ownerDb, "rutas", busPdf(ownerDb, OWNER_UID)));
  await assertFails(publish(ownerDb, "rutas_http", busPdf(ownerDb, OWNER_UID, { linkUrl: "http://x.com/r.pdf" })));
  await assertFails(publish(ownerDb, "rutas_js", busPdf(ownerDb, OWNER_UID, { linkUrl: "javascript:alert(1)" })));
  await assertFails(publish(cafAdminDb, "ajeno", busPdf(cafAdminDb, CAFETERIA_ADMIN_UID)));

  // Un empleado no publica, no reemplaza la imagen ni borra
  await assertFails(
    publish(aliceDb, "falso", post(aliceDb, EMP_ALICE_UID, { hasImage: false, body: "Menú falso" }))
  );
  await assertFails(
    posts(aliceDb).doc("menu_53").collection("attachments").doc("image").set(image(aliceDb, EMP_ALICE_UID))
  );
  await assertFails(posts(aliceDb).doc("menu_53").delete());

  // El área retira solo lo suyo, con todo e imagen
  await assertFails(posts(cafAdminDb).doc("rutas").delete());
  const removal = cafAdminDb.batch();
  removal.delete(posts(cafAdminDb).doc("menu_53").collection("attachments").doc("image"));
  removal.delete(posts(cafAdminDb).doc("menu_53"));
  await assertSucceeds(removal.commit());
});
