export const dynamic="force-dynamic";
const retired=()=>Response.json({error:"This quiz now uses volunteer score entry. Open /volunteer or /coordinator."},{status:410,headers:{"Cache-Control":"no-store"}});
export const GET=retired;
export const POST=retired;
