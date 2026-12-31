import { defineEventHandler, getQuery, getRequestURL, sendRedirect, setCookie } from "h3";
import { useRuntimeConfig } from "#imports";
import { exchangeLoginCode, LOGIN_CODE_PARAM, TOKEN_STORAGE_KEY } from "@vch-lt/path/server";

const PATH_TOKEN_CONTEXT_KEY = "pathToken";

// Nitro bundles this file from node_modules without compiling TypeScript, so it can't use type syntax.
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const code = typeof query[LOGIN_CODE_PARAM] === "string" ? query[LOGIN_CODE_PARAM] : "";
  // Older Path servers send the token itself.
  let token = typeof query["path-token"] === "string" ? query["path-token"] : "";
  if (!code && !token) return;

  if (code) {
    token = await exchangeLoginCode(code, useRuntimeConfig(event).public.pathSDK).catch((error) => {
      console.error("[@vch-lt/path] Could not complete the Path login.", error);
      return "";
    });
  }

  if (token) {
    setCookie(event, TOKEN_STORAGE_KEY, token, {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: false,
    });
  }

  if (code) {
    // Redirect so the browser never loads a page whose URL still holds the used code.
    const url = getRequestURL(event);
    url.searchParams.delete(LOGIN_CODE_PARAM);
    // A leading "//" would send the browser to another host.
    return sendRedirect(event, url.pathname.replace(/^\/+/, "/") + url.search);
  }

  // Store in event context so the current SSR render is authenticated without a redirect
  event.context[PATH_TOKEN_CONTEXT_KEY] = token;
});
