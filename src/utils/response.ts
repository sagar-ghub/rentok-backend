import { Response } from "express";
import { ApiResponse } from "../types";

export const sendSuccess = <T>(
  res: Response,
  message: string,
  data?: T,
  statusCode = 200
): Response<ApiResponse<T>> => {
  const payload =
    data && typeof data === "object" && !Array.isArray(data)
      ? { success: true, message, ...(data as Record<string, unknown>) }
      : { success: true, message, data };
  return res.status(statusCode).json({
    ...payload,
  });
};

export const sendError = (
  res: Response,
  message: string,
  statusCode = 400,
  error?: string
): Response<ApiResponse> => {
  return res.status(statusCode).json({
    success: false,
    message,
    error,
  });
};
