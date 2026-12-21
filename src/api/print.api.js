import { api } from "./client";

export const printApi = {
  network: ({ host, port = 9100, dataBase64 }) =>
    api.post("/print/network", { host, port, dataBase64 }, { timeout: 20000 }),
};

