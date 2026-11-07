// Liveness for Docker and uptime monitors: the Next.js server is up and answering. Deliberately cheap: no backend call,
// no version, no environment details.
export async function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
