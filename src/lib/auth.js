import { sb } from "./supabaseClient";

// La Aura app access is intentionally blocked for now. To restore it later, map `laaura`
// back to an active role here and re-enable its dedicated pickup-point config in `src/lib/pickup.js`.
export const BLOCKED_LOCATION_ROLE = "blocked_location";

const EMAIL_ROLE_FALLBACK = {
  "rahaf@she-store.com": "rahaf",
  "reem@she-store.com": "reem",
  "rawand@she-store.com": "rawand",
  "laaura@she-store.com": BLOCKED_LOCATION_ROLE,
};

export function isBlockedRole(role) {
  return String(role || "").trim().toLowerCase() === BLOCKED_LOCATION_ROLE;
}

function normalizeRole(rawRole, email = "") {
  const role = String(rawRole || "").trim().toLowerCase();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const isLaauraEmail =
    normalizedEmail.includes("laaura") || normalizedEmail.includes("la.aura") || normalizedEmail.includes("aura");
  if (["maryamti@she-store.com","nablus@she-store.com"].includes(normalizedEmail)) return BLOCKED_LOCATION_ROLE;
  if (normalizedEmail === "tulkarmgher@she-store.com") {
    return role === "pickup" ? "tulkarmgher" : BLOCKED_LOCATION_ROLE;
  }
  if (["maryamti","maryam","مريمتي","nablus","nabls","نابلس","tulkarmgher"].includes(role)) return BLOCKED_LOCATION_ROLE;

  if (!role) {
    if (normalizedEmail.includes("rahaf")) return "rahaf";
    if (normalizedEmail.includes("rawand")) return "rawand";
    if (normalizedEmail.includes("reem")) return "reem";
    if (isLaauraEmail) return BLOCKED_LOCATION_ROLE;
    return "viewer";
  }

  if (role === "rahaf" || role === "owner" || role === "admin") return "rahaf";

  if (role === "pickup" || role === "pickuppoint" || role === "pickup point") {
    return BLOCKED_LOCATION_ROLE;
  }

  if (role === "laaura" || role === "la aura" || role === "aura") {
    return BLOCKED_LOCATION_ROLE;
  }

  if (role === "rawand") return "rawand";
  if (role === "reem") return "reem";

  if (role === "viewer" || role === "view" || role === "readonly" || role === "read_only") {
    if (normalizedEmail.includes("rawand")) return "rawand";
    return "reem";
  }

  if (isLaauraEmail) return BLOCKED_LOCATION_ROLE;

  return role;
}

export async function getCurrentUserProfile() {
  const {
    data: { session }
  } = await sb.auth.getSession();

  if (!session) {
    return { authenticated: false, role: "viewer", user: null, email: "", blocked: false };
  }

  const {
    data: { user }
  } = await sb.auth.getUser();

  const email = String(user?.email || "").toLowerCase();
  const userId = String(user?.id || "");

  if (!userId) {
    const role = normalizeRole(EMAIL_ROLE_FALLBACK[email], email);
    if (isBlockedRole(role)) {
      try {
        await sb.auth.signOut();
      } catch (signOutError) {
        console.error("blocked role sign out error", signOutError);
      }

      return {
        authenticated: false,
        role,
        user: null,
        email,
        blocked: true
      };
    }

    return {
      authenticated: true,
      role,
      user,
      email,
      blocked: false
    };
  }

  const { data, error } = await sb
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("role read error", error);
  }

  const role = normalizeRole(data?.role || EMAIL_ROLE_FALLBACK[email], email);

  if (isBlockedRole(role)) {
    try {
      await sb.auth.signOut();
    } catch (signOutError) {
      console.error("blocked role sign out error", signOutError);
    }

    return {
      authenticated: false,
      role,
      user: null,
      email,
      blocked: true
    };
  }

  return {
    authenticated: true,
    role,
    user,
    email,
    blocked: false
  };
}
