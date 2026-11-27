export default {
  fetch() {
    const apiUrl = (process.env.API_URL || "").trim().replace(/\/+$/, "");

    if (!apiUrl) {
      return Response.json(
        { error: "API_URL is not configured for this deployment." },
        { status: 500 },
      );
    }

    return Response.json(
      { apiUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
};
