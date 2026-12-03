import axios, { type AxiosRequestConfig } from "axios";
import type { Result } from "./types";

export const apiBase = (process.env.NEXT_PUBLIC_API_URL || "/api/v1").replace(/\/$/, "");
export const api = axios.create({ baseURL: apiBase, withCredentials: true });
export const sessionKey = ["session"] as const;
export const sessionExpiredEvent = "smart-file:session-expired";

api.interceptors.response.use((response) => response, (error: unknown) => {
  if (typeof window !== "undefined" && axios.isAxiosError(error) && error.response?.status === 401) {
    const path = error.config?.url;
    if (path && !["/auth/me", "/auth/login", "/auth/register"].includes(path)) {
      window.dispatchEvent(new Event(sessionExpiredEvent));
    }
  }
  return Promise.reject(error);
});

export async function request<T>(path: string, config?: AxiosRequestConfig): Promise<Result<T>> {
  return (await api.request<Result<T>>({ url: path, ...config })).data;
}

export function statusOf(error: unknown) {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

export function errorText(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (typeof error.response?.data?.message === "string") return error.response.data.message;
    if (error.response?.status === 413) return "The upload exceeds the server’s size limit.";
    if (!error.response || error.response.status >= 500) return "The server could not complete the request. Please try again.";
  }
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export const assetUrl = (path: string) => apiBase + path;
