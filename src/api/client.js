import axios from "axios";
import { API_URL } from "../lib/env";

export const api = axios.create({ baseURL: API_URL, timeout: 15000 });

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

// authStore registers itself here to log out on a 401 without api/client.js
// importing the store directly (would be circular — the store imports this
// file to make requests).
let onUnauthorized = null;
export function registerUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

function formatApiErrorMessage(error) {
  const apiMessage = error.response?.data?.error?.message;
  if (apiMessage) return apiMessage;

  const rawMessage = error.message ?? "";
  if (error.code === "ECONNABORTED" || /timeout/i.test(rawMessage)) {
    return "Low internet connection. Please check your internet and try again.";
  }
  if (!error.response || error.code === "ERR_NETWORK" || /network error|failed to fetch/i.test(rawMessage)) {
    return "No or slow internet connection. Please check your internet and try again.";
  }
  return rawMessage || "Something went wrong";
}

// Every response resolves to the backend's envelope as-is ({ success, data,
// meta? }) — callers destructure `data`/`meta` themselves. See
// .claude/skills/api-design/skill.md.
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const requestUrl = error.config?.url || "";
    const isLoginRequest = requestUrl.includes("/auth/login");
    if (error.response?.status === 401 && !isLoginRequest && onUnauthorized) {
      onUnauthorized();
    }
    return Promise.reject(new Error(formatApiErrorMessage(error)));
  }
);
