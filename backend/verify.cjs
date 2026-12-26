const m=require('mongoose'),fs=require('fs'),email='demo@example.com', path=process.env.USERPROFILE+'\\DevPilot-login.txt';
(async()=>{
await m.connect('mongodb://127.0.0.1:27019/devpilot_local');
const User=require('./src/models/User');
if(!await User.exists({email})){
const password='Dp!7'+require('crypto').randomBytes(12).toString('hex');
fs.writeFileSync(path,email+'\r\n'+password,{flag:'wx'});
await User.create({name:'Local Demo',email,password:await require('bcryptjs').hash(password,12),userType:'technical',isEmailVerified:true});
}
const password=fs.readFileSync(path,'utf8').split('\n')[1];
const base='http://127.0.0.1:5173';
for(const page of ['/','/src/main.jsx','/dashboard'])console.log(page,(await fetch(base+page)).status);
const res=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email,password})});
const data=await res.json();console.log('login',res.status,Object.keys(data));
const r=await fetch(base+'/api/projects',{headers:{Authorization:'Bearer '+data.token}});console.log('projects',r.status);
})().catch(e=>console.log(e.name)).finally(()=>m.disconnect())
