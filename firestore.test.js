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
    aliceDb.collection("voc_tickets").doc("bad_anon").set(
      buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL, {
        anonymousRequested: true,
        authorName: "Alice",
        authorEmail: EMP_ALICE_EMAIL,
      })
    )
  );
  await assertSucceeds(
    aliceDb.collection("voc_tickets").doc("voc_caf_anon").set(
      buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL, {
        anonymousRequested: true,
        authorName: "Anónimo",
        authorEmail: "",
      })
    )
  );

  // Bob submits RH ticket
  await assertSucceeds(
    bobDb.collection("voc_tickets").doc("voc_hr_1").set(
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
  const ticketRef = aliceDb.collection("voc_tickets").doc("voc_with_photo");
  const photoRef = ticketRef.collection("attachments").doc("photo");
  const batch = aliceDb.batch();
  batch.set(
    ticketRef,
    buildTicket(aliceDb, EMP_ALICE_UID, EMP_ALICE_EMAIL, {
      hasPhoto: true,
      anonymousRequested: true,
      authorName: "Anónimo",
      authorEmail: "",
    })
  );
  batch.set(photoRef, {
    userId: EMP_ALICE_UID,
    mime: "image/jpeg",
    data: "/9j/4AAQSkZJRgABAQAAAQABAAD/",
    width: 640,
    height: 480,
    createdAt: ts(aliceDb),
  });
  await assertSucceeds(batch.commit());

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
