declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    QUIZMASTER_PASSWORD?: string;
    QUIZMASTER_SESSION_SECRET?: string;
  }
}
