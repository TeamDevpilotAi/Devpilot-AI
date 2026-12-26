const m=require('mongoose');
m.connect('mongodb://127.0.0.1:27019/admin',{serverSelectionTimeoutMS:3000}).then(async()=>{try{await m.connection.db.admin().command({shutdown:1})}finally{process.exit()}})
