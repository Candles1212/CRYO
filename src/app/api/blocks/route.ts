import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDatabase } from "@/lib/mongodb";
export const runtime="nodejs";
async function auth(){const s=await createClient();const {data:{user},error}=await s.auth.getUser();return error||!user?null:user;}
export async function GET(){
 try{const user=await auth();if(!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const db=await getDatabase();const rows=await db.collection("blocked_users").find({ownerId:user.id}).sort({createdAt:-1}).toArray();
 const ids=rows.map(x=>x.blockedUserId);const people=await db.collection("users").find({authUserId:{$in:ids}},{projection:{_id:0,authUserId:1,username:1}}).toArray();const names=new Map(people.map(x=>[x.authUserId,x.username]));
 return NextResponse.json({blocked:rows.map(x=>({userId:x.blockedUserId,username:names.get(x.blockedUserId)||"Deleted account"}))});
 }catch{return NextResponse.json({error:"Could not load blocked users."},{status:503});}
}
export async function POST(request:Request){
 try{const user=await auth();if(!user)return NextResponse.json({error:"Sign in required."},{status:401});const body=await request.json().catch(()=>null);const suppliedId=typeof body?.userId==="string"?body.userId.trim():"";const username=typeof body?.username==="string"?body.username.trim().toLowerCase().replace(/^@/,""):"";
 if((!suppliedId&&!username)||suppliedId===user.id)return NextResponse.json({error:"Enter a valid username."},{status:400});const db=await getDatabase();const target=await db.collection("users").findOne({...(suppliedId?{authUserId:suppliedId}:{usernameLower:username}),suspended:{$ne:true}});const userId=target?.authUserId||"";if(!userId||userId===user.id)return NextResponse.json({error:"Member not found."},{status:404});
 if(!target)return NextResponse.json({error:"Member not found."},{status:404});
 await db.collection("blocked_users").updateOne({ownerId:user.id,blockedUserId:userId},{$setOnInsert:{ownerId:user.id,blockedUserId:userId,createdAt:new Date()}},{upsert:true});return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:"Could not block this member."},{status:503});}
}
export async function DELETE(request:Request){
 try{const user=await auth();if(!user)return NextResponse.json({error:"Sign in required."},{status:401});const userId=new URL(request.url).searchParams.get("userId")||"";if(!userId||userId===user.id)return NextResponse.json({error:"Invalid member."},{status:400});
 await (await getDatabase()).collection("blocked_users").deleteOne({ownerId:user.id,blockedUserId:userId});return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:"Could not unblock this member."},{status:503});}
}