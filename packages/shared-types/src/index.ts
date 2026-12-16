/**
 * Wire contracts shared by the web and mobile clients.
 *
 * These mirror the Java DTOs one-for-one. When a record changes on the server,
 * change it here too — the compiler then points at every call site that needs
 * updating, which is the whole reason this package exists.
 */

export * from './user.js';
export * from './chat.js';
export * from './message.js';
export * from './presence.js';
export * from './call.js';
export * from './realtime.js';
export * from './status.js';
