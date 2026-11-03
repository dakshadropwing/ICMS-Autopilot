export function generateStaticParams() {
  return [{ id: 'demo-123' }];
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
