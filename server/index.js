import {createApp} from './app.js';
import {createStore} from './store.js';
const store=await createStore();
const server=createApp(store).listen(process.env.PORT||3000,()=>console.log('RepairShare workshop listening; '+store.mode+' storage'));
const stop=()=>server.close(async()=>{await store.close();process.exit(0);});process.on('SIGTERM',stop);process.on('SIGINT',stop);
