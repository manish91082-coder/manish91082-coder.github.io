// Local browser test fixtures speak only to Playwright-intercepted loopback endpoints.
export function fixtureEnabled(flag) {
  const url = new URL(window.location.href);
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.searchParams.get(flag) === "fixture";
}

export async function callFixtureRpc(flag, namespace, name, args) {
  if (!fixtureEnabled(flag)) throw new Error("Fixture disabled");
  const response = await fetch(new URL(`./${namespace}/${name}`, import.meta.url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
    credentials: "omit",
    redirect: "error"
  });
  if (!response.ok) {
    const error = new Error("Fixture request failed");
    error.status = response.status;
    const body = await response.json().catch(() => null);
    if (typeof body?.code === "string") error.code = body.code;
    throw error;
  }
  return response.json();
}
