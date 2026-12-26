import { MongoClient } from 'mongodb';
let promise;
export function getClient(){
 if(!promise){
  const client=new MongoClient(process.env.MONGODB_URI,{maxPoolSize:5,minPoolSize:0,maxIdleTimeMS:30000,serverSelectionTimeoutMS:7000});
  promise=client.connect().catch(e=>{promise=undefined;client.close().catch(()=>{});throw e});
 }
 return promise;
}
export async function getDb(){return (await getClient()).db('kahraman_discovery')}
