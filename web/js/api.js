// Servicio de datos que usa toda la página: Firebase (backend.js) o la demostración (demo/backend.js).
export let api = null;
export const setApi = (backend) => { api = backend; };
