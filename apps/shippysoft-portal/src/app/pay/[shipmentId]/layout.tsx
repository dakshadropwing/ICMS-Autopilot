export function generateStaticParams() {
  return [{ shipmentId: 'demo-123' }];
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
