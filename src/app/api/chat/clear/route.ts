import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {getDatabase} from "@/lib/mongodb";
export const runtime="nodejs";
export async function POST(){
 try{const s=await createClient();const {data:{user},error}=await s.auth.getUser();if(error||!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const db=await getDatabase();const col=db.collection("messages");const result=await col.updateMany({participants:user.id},{$addToSet:{hiddenFor:user.id}});
 await col.deleteMany({participants:user.id,$expr:{$setIsSubset:["$participants","$hiddenFor"]}});
 await db.collection("contact_names").deleteMany({ownerId:user.id});
 return NextResponse.json({ok:true,hiddenCount:result.modifiedCount});
 }catch{return NextResponse.json({error:"Could not clear your chat history."},{status:503});}
}