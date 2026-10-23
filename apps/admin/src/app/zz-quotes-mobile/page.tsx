import { notFound } from 'next/navigation';
export default function Page() { if (process.env.NODE_ENV === 'production') notFound(); return <iframe title="375px quotation QA" src="/zz-quotes-qa/" width="375" height="812" style={{border:0}} />; }
