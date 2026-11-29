import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public retryable = false) {
    super(message);
    this.name = 'HttpError';
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: error.issues[0]?.message || 'Request validation failed.', retryable: false } }, { status: 400 });
  }
  if (error instanceof HttpError) {
    return NextResponse.json({ error: { code: error.code, message: error.message, retryable: error.retryable } }, { status: error.status });
  }

  const rawMessage = error instanceof Error
    ? error.message
    : (typeof error === 'object' && error !== null && 'message' in error ? String((error as { message: unknown }).message) : '');
  if (rawMessage.includes('APP_DATA_VALUE_TOO_LARGE')) {
    return NextResponse.json({ error: { code: 'VALUE_TOO_LARGE', message: 'A single stored value cannot exceed 16 KB.', retryable: false } }, { status: 413 });
  }
  if (rawMessage.includes('APP_DATA_PROJECT_QUOTA_EXCEEDED')) {
    return NextResponse.json({ error: { code: 'PROJECT_STORAGE_LIMIT', message: 'This app has reached its 100 KB data storage limit.', retryable: false } }, { status: 413 });
  }
  if (rawMessage.toLowerCase().includes('not configured')) {
    return NextResponse.json({ error: { code: 'CONFIGURATION_REQUIRED', message: rawMessage, retryable: false } }, { status: 503 });
  }
  return NextResponse.json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error. Please retry or check the deployment logs.', retryable: true } }, { status: 500 });
}
