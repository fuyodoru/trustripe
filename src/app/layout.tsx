import type { Metadata } from 'next';
import './globals.css';
export const metadata:Metadata={title:'Trustripe — Payment Controls for AI Agents',description:'Explainable payment security for people and their AI agents. Hackathon sandbox.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
