import type { Metadata } from "next";
import "./globals.css";
import "./score.css";
export const metadata: Metadata = {title:"Circuit Clash | IEEE CASS TKMCE",description:"Live competition control for CIRCUIT CLASH",icons:{icon:"/favicon.svg"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
