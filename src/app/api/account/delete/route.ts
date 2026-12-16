import {NextResponse} from "next/server";
import {createClient as createSupabaseClient} from "@supabase/supabase-js";
import {createClient} from "@/lib/supabase/server";
import {getDatabase} from "@/lib/mongodb";
export const runtime="nodejs";
export async function POST(request:Request){
 try{const session=await createClient();const {data:{user},error}=await session.auth.getUser();if(error||!user)return NextResponse.json({error:"Sign in required."},{status:401});
 const body=await request.json().catch(()=>null);if(body?.confirmation!=="DELETE MY ACCOUNT")return NextResponse.json({error:"Type DELETE MY ACCOUNT to confirm."},{status:400});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)return NextResponse.json({error:"Account deletion is not configured. No data was changed."},{status:503});
 const db=await getDatabase();const profile=await db.collection("users").findOne({authUserId:user.id});
 if(!profile||profile.role==="admin"||user.email?.toLowerCase()==="ahmedcottage@gmail.com")return NextResponse.json({error:"This account cannot be deleted from this screen."},{status:403});
 const admin=createSupabaseClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});const {error:delError}=await admin.auth.admin.deleteUser(user.id);
 if(delError)return NextResponse.json({error:"Supabase could not delete this login. App data was not changed."},{status:502});
 const id=user.id;const tasks=await Promise.allSettled([
 db.collection("messages").deleteMany({$or:[{participants:id},{senderId:id},{recipientId:id}]}),db.collection("users").deleteMany({authUserId:id}),
 db.collection("e2ee_keys").deleteMany({userId:id}),db.collection("push_subscriptions").deleteMany({userId:id}),db.collection("fcm_tokens").deleteMany({userId:id}),
 db.collection("blocked_users").deleteMany({$or:[{ownerId:id},{blockedUserId:id}]}),db.collection("contact_names").deleteMany({$or:[{ownerId:id},{peerId:id}]}),
 db.collection("reports").deleteMany({$or:[{reporterId:id},{reportedUserId:id}]}),db.collection("announcements").deleteMany({$or:[{targetUserId:id},{createdBy:id}]})]);
 if(tasks.some(x=>x.status==="rejected"))return NextResponse.json({ok:false,partial:true,error:"Your login was deleted, but some app data cleanup needs administrator review."},{status:503});
 return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:"Account deletion could not be completed."},{status:503});}
}