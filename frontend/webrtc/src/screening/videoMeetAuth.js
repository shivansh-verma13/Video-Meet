const signedOut = { authenticated: false };
const signupUsername = /^[a-zA-Z0-9_.-]{3,64}$/;
export const previewSignupPassword = "demo-only-2026";

class VideoMeetAuthError extends Error {
  constructor(code) {
    super("VideoMeet authentication request failed");
    this.code = code;
  }
}

function validSession(data) {
  if (data?.authenticated === false) return signedOut;
  if (data?.authenticated === true && typeof data.user?.id === "string" && data.user.id && typeof data.user?.username === "string" && data.user.username) return data;
  throw new Error("Invalid session response");
}

// Explicit opt-in adapter. The Screening Room defaults to a local fictional fixture.
export function createVideoMeetAuth({ apiBase = "", fetchImpl = (...args) => window.fetch(...args) } = {}) {
  const base = apiBase.replace(/\/$/, "");
  async function request(path, method, body, signal) {
    const result = await fetchImpl(base + "/auth/" + path, {
      method, credentials: "include", cache: "no-store", signal, ...(path === "delete-account" && { redirect: "error" }),
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!result.ok) {
      const code = path === "signup" && result.status === 409 ? "USERNAME_UNAVAILABLE"
        : result.status === 429 ? "TRY_AGAIN_LATER"
        : path === "signup" && result.status === 400 ? "INVALID_SIGNUP"
        : "AUTH_FAILED";
      throw new VideoMeetAuthError(code);
    }
    if (path === "logout" || path === "delete-account") {
      if (result.status !== 204) throw new Error("Expected an empty account action response");
      return;
    }
    const session = validSession(await result.json());
    if ((path === "login" || path === "signup") && !session.authenticated) throw new Error("VideoMeet sign-in failed");
    if (path === "signup" && result.status !== 201) throw new Error("Invalid sign-up response");
    return session;
  }
  return {
    session: signal => request("session", "GET", undefined, signal),
    signup: (credentials, signal) => request("signup", "POST", credentials, signal),
    login: (credentials, signal) => request("login", "POST", credentials, signal),
    logout: signal => request("logout", "POST", undefined, signal),
    deleteAccount: ({password}, signal) => request("delete-account", "POST", {password}, signal),
  };
}

export function createSampleVideoMeetAuth() {
  let session = signedOut;
  // Preview records contain only fictional usernames. The demo password is fixed,
  // never written to storage, and cannot be replaced with a real password.
  const created = new Map();
  const openSession = username => {
    session = { authenticated: true, user: { id: username.toLowerCase(), username } };
    return session;
  };
  return {
    preview: true,
    initialSession: signedOut,
    session: async () => session,
    login: async ({ username, password }) => {
      const key = username.trim().toLowerCase();
      if (key === "sample-guest" && password === "demo-only") return openSession("sample-guest");
      if (created.has(key) && password === previewSignupPassword) return openSession(created.get(key));
      throw new VideoMeetAuthError("AUTH_FAILED");
    },
    signup: async ({ username, password }) => {
      if (!signupUsername.test(username) || password !== previewSignupPassword) throw new VideoMeetAuthError("INVALID_SIGNUP");
      const key = username.toLowerCase();
      if (key === "sample-guest" || created.has(key)) throw new VideoMeetAuthError("USERNAME_UNAVAILABLE");
      created.set(key, username);
      return openSession(username);
    },
    logout: async () => { session = signedOut; },
  };
}
