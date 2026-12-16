import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime = "nodejs";
async function signedIn() { const supabase = await createClient(); const { data, error } = await supabase.auth.getUser(); return error ? null : data.user; }
export async function GET(request: Request) {
  try {
    const user = await signedIn(); if (!user) return new NextResponse(null,{status:401});
    const id = new URL(request.url).searchParams.get("id") || user.id;
    const found = await (await getDatabase()).collection("users").findOne({authUserId:id},{projection:{photo:1}});
    const photo = typeof found?.photo === "string" ? found.photo : "";
    const match = photo.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return new NextResponse(null,{status:404});
    const bytes=Buffer.from(match[2],"base64"); if(!bytes.length || bytes.length>110000) return new NextResponse(null,{status:404});
    return new NextResponse(bytes,{headers:{"Content-Type":"image/"+match[1],"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  } catch { return new NextResponse(null,{status:503}); }
}
export async function PUT(request: Request) {
  try {
    const user=await signedIn(); if(!user) return NextResponse.json({error:"Sign in required."},{status:401});
    const body=await request.json().catch(()=>null); const photo=typeof body?.photo==="string"?body.photo:"";
    if(photo && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)||photo.length>150000))
      return NextResponse.json({error:"Choose a smaller JPG, PNG or WebP photo."},{status:400});
    const db=await getDatabase();
    const result=await db.collection("users").updateOne({authUserId:user.id},
      {$set:{photo,updatedAt:new Date()},$setOnInsert:{authUserId:user.id,email:user.email?.toLowerCase(),username:String(user.user_metadata?.username||user.email?.split("@")[0]||"member"),role:user.email?.toLowerCase()==="ahmedcottage@gmail.com"?"admin":"member",createdAt:new Date()}},{upsert:true});
    if(!result.acknowledged) return NextResponse.json({error:"Database did not confirm the photo update."},{status:503});
    return NextResponse.json({ok:true});
  } catch { return NextResponse.json({error:"Could not save the profile photo. Please try again."},{status:503}); }
}