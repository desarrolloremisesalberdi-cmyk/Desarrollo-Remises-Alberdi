// Desde la raíz: node pruebas/pru-01/autorizacion.cjs
// Crea exclusivamente datos ficticios en el laboratorio seleccionado.
const fs=require('fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {parseEnv}=require('node:util');
const env=parseEnv(fs.readFileSync('backend/.env','utf8')), destination=new URL(env.DATABASE_URL);
assert.equal(destination.host,'127.0.0.1:55432');assert.equal(destination.pathname,'/alberdi_pruebas');
assert.equal(env.ALBERDI_ENV,'test');assert.ok(!env.EMAIL_USER&&!env.EMAIL_PASS);
Object.assign(process.env,env);
process.env.ALBERDI_ROUTE_FIXTURES='true';
if (fs.existsSync('.env.pg-local/push-key.secret')) {
 process.env.ALBERDI_PUSH_KEY=fs.readFileSync('.env.pg-local/push-key.secret','utf8').trim();
}
const {Client}=require('../../backend/node_modules/pg');
const db=new Client({connectionString:destination.href,ssl:false,connectionTimeoutMillis:3000});
const admin=new Client({host:'127.0.0.1',port:55432,database:'alberdi_pruebas',user:'alberdi_lab_admin',password:fs.readFileSync('.env.pg-local/admin.secret','utf8').trim(),ssl:false,connectionTimeoutMillis:3000});
const bcrypt=require('../../backend/node_modules/bcrypt'),{tokenDigest}=require('../../backend/session-store');
const {fork}=require('node:child_process');
const path=require('node:path');
const realFetch=globalThis.fetch;
let backend;
async function boot() {
 backend=fork(path.join(__dirname,'viajes-backend.cjs'));
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('El backend de ensayo no inició')),5000);
  backend.once('exit',()=>{clearTimeout(timer);reject(Error('El backend de ensayo terminó'));});
  backend.once('message',port=>{clearTimeout(timer);resolve(port);});
 });
}
async function stop() {
 const child=backend;
 if (!child || child.exitCode!==null || child.signalCode!==null) return;
 await new Promise(resolve=>{child.once('exit',resolve);child.kill();});
}
const recorded=[];
const sampleImage='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2FEAAAAASUVORK5CYII=';
let seq=0;
function rawSocket(port, token){
  const ws=new WebSocket('ws://127.0.0.1:'+port+'/socket.io/?EIO=4&transport=websocket');
  const events=[], pending=new Map();
  const connected=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Socket timeout')),4000);
    ws.addEventListener('message',({data})=>{
      if(data.startsWith('0'))ws.send('40'+JSON.stringify(token?{token}:{}));
      if(data.startsWith('40')||data.startsWith('44')){clearTimeout(timer);resolve(data.slice(0,2));}
      if(data==='2')ws.send('3');
      if(data.startsWith('42'))events.push(JSON.parse(data.slice(2)));
      const m=/^43(\d+)(\[.*)$/.exec(data);
      if(m&&pending.has(m[1])){pending.get(m[1])(JSON.parse(m[2])[0]);pending.delete(m[1]);}
    });
  });
  return {ws,events,connected, ack(event,data){return new Promise((resolve,reject)=>{
   const n=String(++seq);pending.set(n,resolve);ws.send('42'+n+JSON.stringify([event,data]));
   setTimeout(()=>reject(Error('ACK timeout')),3000).unref();
  });}};
}
boot().then(async port=>{
 await db.connect();await admin.connect();
 const identity=(await admin.query("SELECT current_database(), inet_server_port(), current_setting('data_directory')")).rows[0];
 assert.equal(identity.current_database,'alberdi_pruebas');assert.equal(identity.inet_server_port,55432);
 assert.equal(require('path').resolve(identity.current_setting),require('path').resolve('.env.pg-local/data'));
 let base='http://127.0.0.1:'+port;
 async function restart(){await stop();port=await boot();base='http://127.0.0.1:'+port;}
 async function call(path, status, token, body, method=body?'POST':'GET'){
  const r=await realFetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(5000)});
  recorded.push([method,path.replace(/[a-f0-9-]{36}/ig,':id'),r.status]);
  assert.ok([status].flat().includes(r.status),method+' '+path+' HTTP '+r.status);
  if(r.status===204)return null;
  const obj=await r.json();
  assert.doesNotMatch(JSON.stringify(obj),/"(?:clave|reset_token|token_digest)":/);
  return obj;
 }
 const secret=crypto.randomBytes(20).toString('hex'), hash=await bcrypt.hash(secret,10);
 const nonce=crypto.randomUUID();
 async function passenger(k){
  const email=k+'-'+nonce+'@example.test';
  const {user}=await call('/api/users/register',200,null,{nombre:'Ficticio',apellido:k,dni:'99'+crypto.randomInt(100000,999999),telefono:'0000000000',email,clave:secret});
  const { session }=await call('/api/users/login',200,null,{dni_o_email:email,clave:secret});
  return {id:user.id,token:session.token,email};
 }
 async function staff(role){
  const email=role+'-'+nonce+'@example.test';
  await admin.query('INSERT INTO operadores(email,clave,rol) VALUES($1,$2,$3)',[email,hash,role]);
  const out=await call('/api/seguridad/sesion',201,null,{tipo:'operador',identificador:email,clave:secret});
  assert.equal(out.perfil.rol,role);return out.session.token;
 }
 const owner=await passenger('titular'), other=await passenger('ajeno');
 const operator=await staff('operador'), administrator=await staff('administrador');
 if (process.argv.includes('--historial')) {
  const dni='94'+crypto.randomInt(100000,999999);
  const {chofer}=await call('/api/choferes/register',200,operator,{
   nombre:'Chofer',apellido:'Historial',dni,clave:secret,numero_movil:Number(dni.slice(2))
  });
  const {session}=await call('/api/choferes/login',200,null,{dni,clave:secret});
  const {rows}=await admin.query(`
    INSERT INTO viajes(usuario_id,chofer_id,estado,origen_direccion,destino_direccion,monto_calculado,created_at)
    VALUES ($1,$2,'finalizado','Origen','Destino',100,'2002-01-03T03:00:00Z'),
           ($1,$2,'cancelado','Origen','Destino',NULL,'2002-01-04T03:00:00Z')
    RETURNING id`,[owner.id,chofer.id]);
  try {
   const passengerUrl='/api/viajes/pasajero/'+owner.id;
   const driverUrl='/api/finanzas/chofer/'+chofer.id;
   const states=report=>report.viajes.map(trip=>trip.estado);
   const passengerHistory=await call(passengerUrl,200,owner.token);
   assert.deepEqual(states(passengerHistory),['cancelado','finalizado']);
   assert.equal(passengerHistory.viajes[0].monto_calculado,null);
   assert.equal(passengerHistory.viajes[0].destino_direccion,'Destino');
   await call(passengerUrl,404,other.token);
   assert.deepEqual(states(await call(driverUrl,200,session.token)),['finalizado']);
   assert.deepEqual(states(await call(driverUrl+'?historial=1',200,session.token)),['cancelado','finalizado']);
   const office=await call('/api/finanzas/admin?chofer='+chofer.id,200,operator);
   assert.deepEqual(states(office),['cancelado','finalizado']);
   assert.equal(Number(office.totales.recaudacion),100);
   const matching=await call('/api/finanzas/admin?chofer='+chofer.id+'&pasajero=FICTICIO%20titular',200,operator);
   assert.deepEqual(states(matching),['cancelado','finalizado']);
   assert.equal(Number(matching.totales.recaudacion),100);
   const unmatched=await call('/api/finanzas/admin?chofer='+chofer.id+'&pasajero=ajeno',200,operator);
   assert.equal(unmatched.registros,0);
   await call('/api/finanzas/admin?pasajero=a&pasajero=b',400,operator);
  } finally {
   await admin.query('DELETE FROM viajes WHERE id=ANY($1)',[rows.map(row=>row.id)]);
  }
  await stop();
  console.log('OK historial: tres perfiles, cancelaciones sin cobro y liquidacion intacta');
  process.exit(0);
 }
 if (process.argv.includes('--push-expo')) {
  const {createPushDeviceStore}=require('../../backend/push-device-store');
  const store=createPushDeviceStore(db,crypto.randomBytes(32).toString('hex'));
  const identity={id:owner.id,role:'pasajero'}, otherIdentity={id:other.id,role:'pasajero'};
  const device=crypto.randomUUID(), token='ExpoPushToken[ensayo-sin-red]';
  try {
   assert.equal(await store.register(identity,tokenDigest(owner.token),device,token,'expo'),true);
   assert.equal((await store.list('pasajero',owner.id,'expo'))[0][1].token,token);
   assert.deepEqual(await store.list('pasajero',owner.id),[]);
   assert.equal(await store.register(otherIdentity,tokenDigest(other.token),device,token,'expo'),false);
   await call('/api/seguridad/sesion/cerrar',204,owner.token,{});
   assert.deepEqual(await store.list('pasajero',owner.id,'expo'),[]);
   assert.equal(await store.register(otherIdentity,tokenDigest(other.token),device,token,'expo'),true);
   assert.equal((await store.list('pasajero',other.id,'expo'))[0][1].token,token);
  } finally {
   await admin.query('DELETE FROM dispositivos_push WHERE id=$1',[device]);
  }
  await stop();
  console.log('OK Expo: cifrado, recuperacion y aislamiento de sesiones');
  process.exit(0);
 }
 if (process.argv.includes('--telefonicos')) {
  const origin={lat:-33.041234,lng:-61.167234,direccion:'Origen de ensayo'};
  const destination={lat:-33.05,lng:-61.17,direccion:'Destino de ensayo'};
  async function phoneDriver() {
   const dni='93'+crypto.randomInt(100000,999999);
   const {chofer}=await call('/api/choferes/register',200,operator,{
    nombre:'Chofer',apellido:'Teléfono',dni,clave:secret,numero_movil:Number(dni.slice(2))
   });
   const {session}=await call('/api/choferes/login',200,null,{dni,clave:secret,lat:origin.lat,lng:origin.lng});
   return {id:chofer.id,token:session.token};
  }
  const first=await phoneDriver(), second=await phoneDriver();
  const url='/api/viajes/telefonicos';
  const body={origen:origin,destino:destination,chofer_id:first.id,solicitud_clave:crypto.randomUUID()};
  await call(url,403,owner.token,body);
  const {viaje}=await call(url,201,operator,body);
  assert.equal((await call(url,200,operator,body)).viaje.id,viaje.id);
  const status=async()=> (await call(url,200,operator)).viajes.find(item=>item.id===viaje.id);
  assert.equal((await status()).oferta_chofer_id,first.id);
  assert.equal((await status()).oferta_vigente,true);
  await call(url+'/reasignar',409,operator,{viaje_id:viaje.id,chofer_id:second.id});
  await call('/api/viajes/reject',200,first.token,{viaje_id:viaje.id});
  assert.equal((await status()).oferta_vigente,false);
  await call(url+'/reasignar',200,operator,{viaje_id:viaje.id,chofer_id:second.id});
  await call('/api/viajes/accept',200,second.token,{viaje_id:viaje.id});
  await call('/api/viajes/force-close',200,operator,{viaje_id:viaje.id,monto_manual:1025});
  const {rows:[audit]}=await admin.query('SELECT movimientos FROM despacho_telefonico WHERE viaje_id=$1',[viaje.id]);
  assert.deepEqual(audit.movimientos.map(item=>item.accion),['oferta_manual','reasignacion','cierre_manual']);
  const auto=await call(url,201,operator,{...body,chofer_id:null,solicitud_clave:crypto.randomUUID()});
  const offered=(await call(url,200,operator)).viajes.find(item=>item.id===auto.viaje.id);
  assert.ok(offered.oferta_chofer_id);
  await call('/api/viajes/cancel',200,operator,{viaje_id:auto.viaje.id});
  assert.equal(await status(),undefined);
  await stop();
  console.log('OK despacho telefonico: alta, idempotencia, rechazo, reasignacion, cierre y auditoria');
  process.exit(0);
 }
 if (process.argv.includes('--finanzas')) {
  const { rows } = await admin.query(`
    INSERT INTO viajes(estado,monto_calculado,comision_admin,metodo_pago,created_at)
    SELECT CASE WHEN i=502 THEN 'cancelado' ELSE 'finalizado' END, 100, 15,
           CASE WHEN i % 2=0 THEN 'transferencia' ELSE 'efectivo' END,
           '2001-01-16T03:00:00Z'::timestamptz + (i-1) * interval '1 second'
    FROM generate_series(1,502) i RETURNING id`);
  try {
   const bounds='desde=2001-01-16T03:00:00.000Z&hasta=2001-02-01T03:00:00.000Z';
   const url='/api/finanzas/admin?chofer=sin_asignar&'+bounds;
   await call(url,401);
   await call(url+'&pagina=-1',400,operator);
   const first=await call(url,200,operator);
   const last=await call(url+'&pagina=11',200,operator);
   assert.equal(first.registros,502);
   assert.equal(first.viajes.length,50);
   assert.equal(last.viajes.length,2);
   assert.notEqual(first.viajes[0].id,last.viajes[0].id);
   assert.deepEqual(last.totales,first.totales);
   assert.equal(first.totales.finalizados,501);
   assert.equal(Number(first.totales.recaudacion),50100);
   assert.equal(Number(first.totales.comision),7515);
   assert.equal(Number(first.totales.digital),25000);
   assert.equal(Number(first.totales.efectivo),25100);
   const previous=await call('/api/finanzas/admin?desde=2001-01-01T03:00:00.000Z&hasta=2001-01-16T03:00:00.000Z',200,operator);
   assert.equal(previous.registros,0);
   const otherDriver=await call('/api/finanzas/admin?chofer=2147483647&'+bounds,200,operator);
   assert.equal(otherDriver.registros,0);
  } finally {
   await admin.query('DELETE FROM viajes WHERE id=ANY($1)',[rows.map(row=>row.id)]);
  }
  await stop();
  console.log('OK Finanzas: 502 viajes, filtros, limites y conciliacion');
  process.exit(0);
 }
 const operatorOrigin=new URL(env.OPERATOR_WEB_URL).origin;
 const browserLogin=await realFetch(base+'/api/seguridad/sesion',{
  method:'POST', headers:{Origin:operatorOrigin,'Content-Type':'application/json'},
  body:JSON.stringify({tipo:'operador',identificador:'operador-'+nonce+'@example.test',clave:secret,autorizarNavegador:true})
 });
 assert.equal(browserLogin.status,201);
 assert.equal(browserLogin.headers.get('access-control-allow-origin'),operatorOrigin);
 assert.equal(browserLogin.headers.get('access-control-allow-credentials'),'true');
 const setCookie=browserLogin.headers.get('set-cookie');
 for(const attribute of ['HttpOnly','Secure','SameSite=None','Partitioned']) assert.ok(setCookie.includes(attribute));
 const cookie=setCookie.split(';')[0];
 const credential=cookie.split('=')[1];
 await call('/api/seguridad/sesion',401,credential);
 const restoreBrowser=(headers={})=>realFetch(base+'/api/seguridad/navegador-operador',{
  method:'POST',headers:{Origin:operatorOrigin,...headers}
 });
 assert.equal((await restoreBrowser()).status,401);
 assert.equal((await restoreBrowser({Origin:'https://example.test',Cookie:cookie})).status,403);
 const browserRestore=await restoreBrowser({Cookie:cookie});
 assert.equal(browserRestore.status,200);
 const {session:browserSession}=await browserRestore.json();
 await call('/api/seguridad/sesion',200,browserSession.token);
 const signOut=await realFetch(base+'/api/seguridad/sesion/cerrar',{
  method:'POST',headers:{Origin:operatorOrigin,Cookie:cookie,Authorization:'Bearer '+browserSession.token}
 });
 assert.equal(signOut.status,204);
 assert.equal((await restoreBrowser({Cookie:cookie})).status,401);
 const simulatedDevice={dispositivo:crypto.randomUUID()};
 await call('/api/push/simulado/vincular',401,null,simulatedDevice);
 await call('/api/push/simulado/vincular',403,operator,simulatedDevice);
 await call('/api/push/simulado/vincular',204,owner.token,simulatedDevice);
 await call('/api/push/simulado/vincular',400,other.token,simulatedDevice);
 await call('/api/push/simulado/desvincular',404,other.token,simulatedDevice);
 await call('/api/push/simulado/desvincular',204,owner.token,simulatedDevice);
 if(process.env.ALBERDI_PUSH_KEY){
  const persisted={dispositivo:crypto.randomUUID()};
  await call('/api/push/simulado/vincular',204,other.token,persisted);
  const {createPushDeviceStore}=require('../../backend/push-device-store');
  const store=createPushDeviceStore(db,process.env.ALBERDI_PUSH_KEY);
  const rows=(await db.query('SELECT token_huella, token_cifrado FROM dispositivos_push WHERE id=$1',[persisted.dispositivo])).rows;
  assert.equal(rows.length,1);
  assert.equal(rows[0].token_cifrado.includes(persisted.dispositivo),false);
  assert.equal(rows[0].token_huella.includes(persisted.dispositivo),false);
  await restart();
  assert.equal((await store.list('pasajero',other.id)).some(([id])=>id===persisted.dispositivo),true);
  await call('/api/push/simulado/desvincular',204,other.token,persisted);
  assert.equal((await store.list('pasajero',other.id)).length,0);
  await call('/api/push/simulado/vincular',204,other.token,persisted);
 }
 const dni='98'+crypto.randomInt(100000,999999);
 const {chofer}=await call('/api/choferes/register',200,operator,{nombre:'Ensayo',apellido:'Chofer',dni,clave:secret,numero_movil:Number(dni.slice(2)),foto_dni_base64:sampleImage});
 const driver=(await call('/api/choferes/login',200,null,{dni,clave:secret,lat:-33.04,lng:-61.16})).session.token;
 const restored=await call('/api/seguridad/sesion',200,driver);
 assert.equal(restored.perfil.id,chofer.id);
 assert.ok(!Object.hasOwn(restored,'session')&&!Object.hasOwn(restored,'token'));
 await call('/api/users/login',401,null,{dni_o_email:owner.email,clave:'incorrecta'});
 await call('/api/choferes/logout',401,null,{chofer_id:chofer.id});
 const known=await call('/api/users/forgot-password',200,null,{email:owner.email});
 assert.deepEqual(known,await call('/api/users/forgot-password',200,null,{email:'ausente@example.test'}));
 assert.ok(!('token' in known));
 await call('/api/choferes',401);
 await call('/api/choferes',403,owner.token);
 await call('/api/choferes/'+chofer.id+'/documentos',403,driver);
 const { accesos }=await call('/api/choferes/'+chofer.id+'/documentos',200,operator);
 assert.ok(accesos.dni_foto_url);
 const read=(status,token,acceso)=>call('/api/adjuntos/leer',status,token,{acceso});
 await read(401,null,accesos.dni_foto_url);
 await read(404,driver,accesos.dni_foto_url);
 assert.equal((await read(200,operator,accesos.dni_foto_url)).dataUrl,sampleImage);
 const fleet=(await call('/api/choferes',200,operator)).choferes;
 assert.ok(fleet.every(row=>!('dni_foto_url' in row)&&!('carnet_foto_url' in row)));
 await call('/api/tarifas',403,operator,{});
 await call('/api/tarifas',200,administrator,{bajada_bandera_diurna:1000,precio_100m_diurna:100,bajada_bandera_jubilados:800,precio_100m_jubilados:80,bajada_bandera_nocturna:1000,precio_100m_nocturna:100,porcentaje_comision_agencia:15,precio_espera_hora:6000});
 const anonymous=rawSocket(port);assert.equal(await anonymous.connected,'44');anonymous.ws.close();
 const ds=rawSocket(port,driver), os=rawSocket(port,owner.token), xs=rawSocket(port,other.token);
 for(const s of [ds,os,xs])assert.equal(await s.connected,'40');
 assert.deepEqual(await ds.ack('update_location',{chofer_id:owner.id,estado:'libre',lat:0,lng:0}),{success:false});
 assert.deepEqual(await xs.ack('operator_set_driver_status',{chofer_id:chofer.id,estado:'inactivo'}),{success:false});
 const request={...({origen_lat:-33.04,origen_lng:-61.16,destino_lat:-33.05,destino_lng:-61.17,origen_direccion:'Parada de laboratorio',chofer_destinado_id:chofer.id,costo_fijo:5000}),solicitud_clave:crypto.randomUUID()};
 const [first,second]=await Promise.all([
   call('/api/viajes/request',200,owner.token,request),
   call('/api/viajes/request',200,owner.token,request)
 ]);
 const ride=first.viaje;
 assert.equal(second.viaje.id,ride.id);
 const different=await Promise.all(Array.from({length:2},()=>call('/api/viajes/request',200,owner.token,{...request,solicitud_clave:crypto.randomUUID()})));
 for(const attempt of different) assert.equal(attempt.viaje.id,ride.id);
 const active=async token=>(await call('/api/viajes/activo',200,token)).viaje;
 assert.equal((await active(owner.token)).id,ride.id);
 assert.equal((await active(driver)).id,ride.id);
 assert.equal(await active(other.token),null);
 await call('/api/viajes/activo',401);
 await call('/api/viajes/activo',403,operator);
 for(const action of ['accept','start','cancel','finish']){
   await call('/api/viajes/'+action,401,null,{viaje_id:ride.id});
   await call('/api/viajes/'+action,action==='cancel'?404:403,other.token,{viaje_id:ride.id});
 }
 await call('/api/viajes/pasajero/'+owner.id,404,other.token);
 await call('/api/viajes/accept',200,driver,{viaje_id:ride.id,chofer_id:chofer.id});
 assert.equal((await active(owner.token)).estado,'en_camino');
 await admin.query('UPDATE choferes SET datos_pago=$1 WHERE id=$2',['alberdi.ensayo',chofer.id]);
 await call('/api/viajes/pay',200,owner.token,{viaje_id:ride.id,metodo_pago:'transferencia'});
 assert.equal((await call('/api/viajes/activo',200,owner.token)).chofer.datos_pago,'alberdi.ensayo');
 assert.equal((await call('/api/viajes/activo',200,driver)).chofer.datos_pago,undefined);
 await call('/api/viajes/comprobante',400,owner.token,{viaje_id:ride.id,comprobante_base64:'data:image/png;base64,AA=='});
 await call('/api/viajes/comprobante',400,owner.token,{viaje_id:ride.id,comprobante_base64:'data:image/png;base64,'+Buffer.alloc(5*1024*1024+1).toString('base64')});
 await call('/api/viajes/comprobante',200,owner.token,{viaje_id:ride.id,comprobante_base64:sampleImage});
 const receiptState=await active(owner.token);
 assert.equal(receiptState.comprobante_estado,'enviado');
 assert.equal(receiptState.comprobante_url,undefined);
 await call('/api/viajes/comprobante',409,owner.token,{viaje_id:ride.id,comprobante_base64:sampleImage});
 await call('/api/viajes/validar-comprobante',400,driver,{viaje_id:ride.id,estado:'otro'});
 await call('/api/viajes/validar-comprobante',200,driver,{viaje_id:ride.id,estado:'rechazado'});
 assert.equal((await active(owner.token)).comprobante_estado,'rechazado');
 await call('/api/viajes/comprobante',200,owner.token,{viaje_id:ride.id,comprobante_base64:sampleImage});
 await call('/api/viajes/validar-comprobante',200,driver,{viaje_id:ride.id,estado:'aprobado'});
 assert.equal((await active(owner.token)).comprobante_estado,'aprobado');
 await call('/api/viajes/comprobante',409,owner.token,{viaje_id:ride.id,comprobante_base64:sampleImage});
 await call('/api/viajes/'+ride.id+'/comprobante',404,other.token);
 const receipt=await call('/api/viajes/'+ride.id+'/comprobante',200,driver);
 assert.equal((await read(200,driver,receipt.acceso)).dataUrl,sampleImage);
 await read(404,other.token,receipt.acceso);
 const { createPrivateAttachments, localAttachmentStore } = require('../../backend/private-attachments');
 let clock = 1000;
 const temporary = createPrivateAttachments({ db, store: localAttachmentStore(require('path').resolve('.env.pg-local/private-attachments')),
   clock: () => clock, lifetime: 90_000 });
 const reader = { identity: { role: 'chofer', id: chofer.id }, get: () => 'Bearer ' + driver };
 const grant = temporary.grant(reader, 'viaje', ride.id, null, true);
 assert.equal(await temporary.read(reader, grant), sampleImage);
 clock += 90_000;
 assert.equal(await temporary.read(reader, grant), null);
 const {enlace}=await call('/api/seguridad/viajes/'+ride.id+'/enlaces',201,owner.token,{});
 await call('/api/seguridad/seguimiento',200,enlace.token);
 const revoked=(await call('/api/seguridad/viajes/'+ride.id+'/enlaces',201,owner.token,{})).enlace.token;
 await call('/api/seguridad/viajes/'+ride.id+'/enlaces/revocar',204,owner.token,{token:revoked});
 await call('/api/seguridad/seguimiento',404,revoked);
 const expired=(await call('/api/seguridad/viajes/'+ride.id+'/enlaces',201,owner.token,{})).enlace.token;
 await db.query("UPDATE enlaces_seguimiento SET creado_en=now()-interval '3 hours', vence_en=now()-interval '1 hour' WHERE token_digest=$1",[tokenDigest(expired)]);
 await call('/api/seguridad/seguimiento',404,expired);
 await call('/api/viajes/'+ride.id+'/track',410);
 await call('/api/viajes/start',200,driver,{viaje_id:ride.id});
 assert.equal((await active(driver)).estado,'en_viaje');
 const finish={viaje_id:ride.id,fin_lat:-33.05,fin_lng:-61.17};
 const secondDriverSession=(await call('/api/choferes/login',200,null,{dni,clave:secret,lat:-33.04,lng:-61.16})).session.token;
 assert.notEqual(secondDriverSession,driver);
 const beforeRace=recorded.length;
 await Promise.all([call('/api/viajes/finish',[200,409],driver,finish),call('/api/viajes/finish',[200,409],secondDriverSession,finish)]);
 assert.deepEqual(recorded.slice(beforeRace).map(row=>row[2]).sort(),[200,409]);
 const amounts=async()=> (await db.query('SELECT id,estado,monto_calculado,comision_admin FROM viajes WHERE id=$1',[ride.id])).rows[0];
 const charged=await amounts();
 assert.equal(await active(owner.token),null);
 assert.equal(await active(driver),null);
 await call('/api/seguridad/seguimiento',404,enlace.token);
 await call('/api/finanzas/admin',200,operator);
 await call('/api/viajes/finish',409,driver,{viaje_id:ride.id,fin_lat:-33.05,fin_lng:-61.17});
 await call('/api/viajes/start',409,driver,{viaje_id:ride.id});
 await new Promise(r=>setTimeout(r,100));
 for(const e of ['ride_accepted','ride_started','ride_finished'])assert.equal(os.events.filter(x=>x[0]===e).length,1,e);
 assert.ok(ds.events.some(x=>x[0]==='new_ride_request'));
 assert.ok(!xs.events.some(x=>x[0].startsWith('ride_')||x[0].startsWith('comprobante')));
 for(const peer of [ds,os,xs]) assert.ok(!/"(?:clave|reset_token|token_digest|comprobante_url|dni_foto_url)":/.test(JSON.stringify(peer.events)), 'Se filtraron campos restringidos en eventos');
 await db.query("UPDATE choferes SET estado='libre' WHERE id=$1",[chofer.id]);
 const pending=(await call('/api/viajes/request',200,owner.token,{...request,solicitud_clave:crypto.randomUUID()})).viaje;
 await db.query("UPDATE viajes SET oferta_vence_en=clock_timestamp()-interval '1 second' WHERE id=$1",[pending.id]);
 assert.equal(await active(owner.token),null);
 assert.equal(await active(driver),null);
 await call('/api/viajes/accept',404,driver,{viaje_id:pending.id});
 await db.query("UPDATE sesiones SET vence_en=now()-interval '1 minute' WHERE token_digest=$1",[tokenDigest(other.token)]);
 if(process.env.ALBERDI_PUSH_KEY){
  const {createPushDeviceStore}=require('../../backend/push-device-store');
  assert.deepEqual(await createPushDeviceStore(db,process.env.ALBERDI_PUSH_KEY).list('pasajero',other.id),[]);
 }
 await call('/api/tarifas',401,other.token);
 const expiredSocket=rawSocket(port,other.token);
 assert.equal(await expiredSocket.connected,'44');
 expiredSocket.ws.close();
 const ownerClosed=new Promise(resolve=>os.ws.addEventListener('close',()=>resolve(true),{once:true}));
 await call('/api/seguridad/sesion/cerrar',204,owner.token,{});
 assert.equal(await Promise.race([ownerClosed,new Promise(resolve=>setTimeout(()=>resolve(false),1500))]),true);
 await call('/api/tarifas',401,owner.token);
 const ongoing=(await db.query("INSERT INTO viajes (usuario_id,chofer_id,estado) VALUES ($1,$2,'en_viaje') RETURNING id",[owner.id,chofer.id])).rows[0];
 await call('/api/choferes/logout',200,driver,{chofer_id:chofer.id});
 await call('/api/seguridad/sesion',401,driver);
 const renewed=(await call('/api/choferes/login',200,null,{dni,clave:secret,lat:-33.04,lng:-61.16})).session.token;
 assert.equal((await active(renewed)).id,ongoing.id);
 assert.equal((await db.query('SELECT estado FROM viajes WHERE id=$1',[ongoing.id])).rows[0].estado,'en_viaje');
 await restart();
 assert.equal((await active(renewed)).id,ongoing.id);
 assert.equal((await active(renewed)).estado,'en_viaje');
 const freshOwner=(await call('/api/users/login',200,null,{dni_o_email:other.email,clave:secret})).session.token;
 const restartDni='97'+crypto.randomInt(100000,999999);
 const restartDriver=(await call('/api/choferes/register',200,operator,{nombre:'Chofer',apellido:'Reinicio',dni:restartDni,clave:secret,numero_movil:Number(restartDni.slice(2))})).chofer;
 const restartToken=(await call('/api/choferes/login',200,null,{dni:restartDni,clave:secret,lat:-33.04,lng:-61.16})).session.token;
 const offered=(await call('/api/viajes/request',200,freshOwner,{...request,chofer_destinado_id:restartDriver.id,solicitud_clave:crypto.randomUUID()})).viaje;
 await restart();
 assert.equal((await active(freshOwner)).estado,'solicitado');
 assert.equal((await active(restartToken)).id,offered.id);
 await stop();
 await db.query("UPDATE viajes SET oferta_vence_en=clock_timestamp()-interval '1 second' WHERE id=$1",[offered.id]);
 port=await boot();base='http://127.0.0.1:'+port;
 assert.equal(await active(freshOwner),null);
 assert.equal(await active(restartToken),null);
 const afterExpiry=(await call('/api/viajes/request',200,freshOwner,{...request,chofer_destinado_id:restartDriver.id,solicitud_clave:crypto.randomUUID(),destino_direccion:'Destino de laboratorio'})).viaje;
 const schema007=Object.hasOwn(afterExpiry,'espera_iniciada_en');
 if(schema007) assert.equal(afterExpiry.destino_direccion,'Destino de laboratorio');
 await Promise.all([
  call('/api/viajes/accept',200,restartToken,{viaje_id:afterExpiry.id}),
  call('/api/viajes/accept',404,renewed,{viaje_id:afterExpiry.id})
 ]);
 await restart();
 assert.equal((await active(freshOwner)).id,afterExpiry.id);
 assert.equal((await active(restartToken)).estado,'en_camino');
 const quoteInput={origen:{lat:request.origen_lat,lng:request.origen_lng},destino:{lat:request.destino_lat,lng:request.destino_lng}};
 await call('/api/viajes/estimacion',401,null,quoteInput);
 const quoted=await call('/api/viajes/estimacion',200,freshOwner,quoteInput);
 const coverage=await call('/api/cobertura',200,freshOwner);
 assert.equal(coverage.cobertura.radiusKm,100);
 await call('/api/cobertura',403,operator,{lat:-33,lng:-61,radiusKm:100});
 const coveragePassenger=await passenger('cobertura');
 await call('/api/viajes/request',422,coveragePassenger.token,{...request,destino_lat:0,destino_lng:0});
 assert.deepEqual([quoted.ruta.simulated,quoted.ruta.distanceMeters,quoted.ruta.durationSeconds,quoted.estimacion.currency],[true,2100,360,'ARS']);
 const driverQuote=await call('/api/viajes/estimacion',200,restartToken,{viaje_id:afterExpiry.id});
 assert.deepEqual(driverQuote.estimacion,quoted.estimacion);
 await call('/api/viajes/estimacion',404,renewed,{viaje_id:afterExpiry.id});
 await call('/api/viajes/ruta',422,restartToken,{...quoteInput,destino:{lat:0,lng:0}});
 const reconnected=rawSocket(port,restartToken);
 assert.equal(await reconnected.connected,'40');
 assert.ok(!reconnected.events.some(event=>event[0]==='new_ride_request'));
 reconnected.ws.close();
 const officeDriver=(await call('/api/choferes',200,operator)).choferes.find(row=>row.id===restartDriver.id);
 assert.equal(officeDriver.viaje_activo.id,afterExpiry.id);
 if(schema007){
  const live=rawSocket(port,restartToken);
  assert.equal(await live.connected,'40');
  const passengerSocket=rawSocket(port,freshOwner);
  assert.equal(await passengerSocket.connected,'40');
  const arrival={viaje_id:afterExpiry.id};
  await call('/api/viajes/confirmar-llegada',404,renewed,arrival);
  await call('/api/viajes/confirmar-llegada',409,restartToken,arrival);
  assert.equal((await live.ack('update_location',{chofer_id:restartDriver.id,estado:'ocupado',lat:-33.039,lng:-61.16,gps_timestamp:Date.now()})).success,true);
  await call('/api/viajes/confirmar-llegada',409,restartToken,arrival);
  const confirmed=await call('/api/viajes/confirmar-llegada',200,restartToken,{...arrival,punto_alternativo_confirmado:true});
  assert.equal((await call('/api/viajes/confirmar-llegada',200,restartToken,arrival)).llegada,confirmed.llegada);
  assert.equal((await active(freshOwner)).llegada_confirmada_en,confirmed.llegada);
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.equal(passengerSocket.events.filter(event=>event[0]==='driver_arrived').length,1);
  passengerSocket.ws.close();
  const gps={chofer_id:restartDriver.id,estado:'ocupado',lat:-33.04,lng:-61.16,gps_timestamp:Date.now()};
  await live.ack('update_location',gps);
  await live.ack('update_location',{...gps,lat:-30,gps_timestamp:gps.gps_timestamp-1000});
  const snapshot=await call('/api/viajes/activo',200,freshOwner);
  assert.equal(Number(snapshot.chofer.lat),gps.lat);
  assert.equal(snapshot.chofer.ubicacion_desactualizada,false);
  await live.ack('toggle_espera',{viaje_id:afterExpiry.id,en_espera:true,minutos:0});
  const captured=snapshot.chofer.gps_actualizado_en;
  assert.equal(Date.parse(captured),gps.gps_timestamp);
  await live.ack('update_location',{chofer_id:restartDriver.id,estado:'ocupado'});
  const unchanged=(await call('/api/viajes/activo',200,freshOwner)).chofer;
  assert.equal(unchanged.gps_actualizado_en,captured);
  assert.ok(Date.parse(unchanged.ultima_conexion)>=Date.parse(captured));
  await db.query("UPDATE choferes SET gps_actualizado_en=now()-interval '2 minutes' WHERE id=$1",[restartDriver.id]);
  const follow=(await call('/api/seguridad/viajes/'+afterExpiry.id+'/enlaces',201,freshOwner,{})).enlace.token;
  assert.equal((await call('/api/seguridad/seguimiento',200,follow)).viaje.ubicacion_desactualizada,true);
  assert.equal((await call('/api/viajes/activo',200,freshOwner)).chofer.ubicacion_desactualizada,true);
  await live.ack('update_location',{...gps,gps_timestamp:Date.now()});
  assert.equal((await call('/api/viajes/activo',200,freshOwner)).chofer.ubicacion_desactualizada,false);
  const freshTracking=(await call('/api/seguridad/seguimiento',200,follow)).viaje;
  assert.equal(freshTracking.ubicacion_desactualizada,false);
  assert.equal(freshTracking.ruta.simulated,true);
  assert.equal(freshTracking.ruta.distanceMeters,2100);
  assert.ok(!Object.hasOwn(freshTracking,'origen_lat') && !Object.hasOwn(freshTracking,'pasajero_id'));
  await db.query("UPDATE choferes SET gps_actualizado_en=now()-interval '2 minutes' WHERE id=$1",[restartDriver.id]);
  await call('/api/viajes/activo',401,owner.token);
  await call('/api/viajes/start',200,restartToken,{viaje_id:afterExpiry.id});
  await db.query("UPDATE viajes SET espera_iniciada_en=now()-interval '125 seconds' WHERE id=$1",[afterExpiry.id]);
  const started=(await active(freshOwner)).espera_iniciada_en;
  assert.ok(started);
  await restart();
  const recovered=await active(freshOwner);
  assert.equal(recovered.espera_iniciada_en,started);
  assert.equal(recovered.origen_direccion,request.origen_direccion);
  assert.equal(recovered.destino_direccion,'Destino de laboratorio');
  for(const coordinate of ['origen_lat','origen_lng','destino_lat','destino_lng']) assert.equal(Number(recovered[coordinate]),request[coordinate]);
  assert.equal((await active(restartToken)).destino_direccion,recovered.destino_direccion);
  assert.equal((await call('/api/seguridad/seguimiento',200,follow)).viaje.ubicacion_desactualizada,true);
  const finishWait={viaje_id:afterExpiry.id,fin_lat:request.destino_lat,fin_lng:request.destino_lng,espera_minutos:999};
  await call('/api/viajes/finish',200,restartToken,finishWait);
  await call('/api/viajes/finish',409,restartToken,finishWait);
  const saved=(await db.query('SELECT espera_minutos,costo_espera,monto_calculado,comision_admin FROM viajes WHERE id=$1',[afterExpiry.id])).rows[0];
  assert.deepEqual(Object.values(saved).map(Number),[2,200,5200,780]);
  await call('/api/seguridad/seguimiento',404,follow);
 }
 assert.deepEqual(await amounts(),charged);
 if(!schema007) await call('/api/viajes/cancel',200,freshOwner,{viaje_id:afterExpiry.id});
 await db.query("UPDATE choferes SET estado='libre' WHERE id=$1",[restartDriver.id]);
 const third=await passenger('tercero');
 const offer=token=>call('/api/viajes/request',200,token,{...request,chofer_destinado_id:restartDriver.id,solicitud_clave:crypto.randomUUID()});
 const [left,right]=await Promise.all([offer(freshOwner),offer(third.token)]);
 const race=recorded.length;
 await Promise.all([left,right].map(result=>call('/api/viajes/accept',[200,409],restartToken,{viaje_id:result.viaje.id})));
 assert.deepEqual(recorded.slice(race).map(row=>row[2]).sort(),[200,409]);
 const winner=(await active(restartToken)).id;
 await call('/api/viajes/cancel',200,winner===left.viaje.id?freshOwner:third.token,{viaje_id:winner});
 await db.query("UPDATE choferes SET estado='libre' WHERE id=$1",[restartDriver.id]);
 const loser=winner===left.viaje.id?right:left;
 const loserToken=winner===left.viaje.id?third.token:freshOwner;
 await Promise.all([
  call('/api/viajes/accept',[200,404,409],restartToken,{viaje_id:loser.viaje.id}),
  call('/api/viajes/cancel',200,loserToken,{viaje_id:loser.viaje.id})
 ]);
 assert.equal(await active(loserToken),null);
 assert.equal(await active(restartToken),null);
 assert.deepEqual(await amounts(),charged);
 await db.query("UPDATE choferes SET estado='libre' WHERE id=$1",[restartDriver.id]);
 const deadline=(await offer(loserToken)).viaje;
 await db.query("UPDATE viajes SET oferta_vence_en=clock_timestamp()+interval '1 second' WHERE id=$1",[deadline.id]);
 await admin.query('BEGIN');
 try {
  await admin.query('SELECT id FROM viajes WHERE id=$1 FOR UPDATE',[deadline.id]);
  const attempt=call('/api/viajes/accept',[404,409],restartToken,{viaje_id:deadline.id});
  await admin.query('SELECT pg_sleep(1.2)');
  await admin.query('COMMIT');
  await attempt;
 } catch(error) {
  await admin.query('ROLLBACK');
  throw error;
 }
 const rejected=(await db.query('SELECT estado,chofer_id FROM viajes WHERE id=$1',[deadline.id])).rows[0];
 assert.deepEqual(rejected,{estado:'solicitado',chofer_id:null});
 if(process.argv.includes('--features-012')){
  const buyer=await passenger('cotizacion');
  const rival=await passenger('cotizacion-ajena');
  const destinationDni='96'+crypto.randomInt(100000,999999);
  const car=(await call('/api/choferes/register',200,operator,{nombre:'Chofer',apellido:'Cotizacion',dni:destinationDni,clave:secret,numero_movil:Number(destinationDni.slice(2))})).chofer;
  const driverToken=(await call('/api/choferes/login',200,null,{dni:destinationDni,clave:secret})).session.token;
  const input={origen:{lat:request.origen_lat,lng:request.origen_lng},destino:{lat:request.destino_lat,lng:request.destino_lng}};
  const { cotizacion: expiredQuote }=await call('/api/viajes/estimacion',200,buyer.token,input);
  await db.query("UPDATE public.cotizaciones_viaje SET creado_en=now()-interval '2 hours', vence_en=now()-interval '1 hour' WHERE id=$1",[expiredQuote.id])
    .catch(async error=>{
      if(error.code!=='42501')throw error;
      await admin.query("UPDATE public.cotizaciones_viaje SET creado_en=now()-interval '2 hours', vence_en=now()-interval '1 hour' WHERE id=$1",[expiredQuote.id]);
    });
  const requested={...request, chofer_destinado_id:car.id, solicitud_clave:crypto.randomUUID()};
  await call('/api/viajes/request',409,buyer.token,{...requested,cotizacion_id:expiredQuote.id});
  const quote=await call('/api/viajes/estimacion',200,buyer.token,input);
  assert.equal((Date.parse(quote.cotizacion.expiresAt)-Date.parse(quote.cotizacion.createdAt))/1000,Number(process.env.ALBERDI_QUOTE_TTL_SECONDS||300));
  await call('/api/viajes/request',409,rival.token,{...requested,cotizacion_id:quote.cotizacion.id});
  const {viaje: linked}=await call('/api/viajes/request',200,buyer.token,{...requested,cotizacion_id:quote.cotizacion.id,estimacion:{amount:1}});
  assert.equal(linked.costo_fijo,null);
  const {tarifas: previous}=await call('/api/tarifas',200,administrator);
  await call('/api/tarifas',200,administrator,{...previous,bajada_bandera_diurna:9999,bajada_bandera_nocturna:9999});
  await restart();
  const preserved=await call('/api/viajes/estimacion',200,driverToken,{viaje_id:linked.id});
  assert.equal(preserved.cotizacion.id,quote.cotizacion.id);
  assert.deepEqual(preserved.estimacion,quote.estimacion);
  await call('/api/tarifas',200,administrator,previous);
  const { cobertura: oldCoverage }=await call('/api/cobertura',200,administrator);
  assert.equal(oldCoverage.editable,true);
  await call('/api/cobertura',400,administrator,{lat:999,lng:-61,radiusKm:70});
  await call('/api/cobertura',200,administrator,{lat:-33.04,lng:-61.16,radiusKm:99});
  await restart();
  assert.equal((await call('/api/cobertura',200,administrator)).cobertura.radiusKm,99);
  await call('/api/cobertura',200,administrator,oldCoverage);
  const { destino: unverified }=await call('/api/destinos_fijos',200,administrator,{nombre:'Destino ficticio sin coordenadas '+nonce,precio:3500});
  await call('/api/viajes/estimacion',422,rival.token,{...input,destino_fijo_id:unverified.id});
  await call('/api/viajes/request',422,rival.token,{...requested,destino_fijo_id:unverified.id});
  await call('/api/publicidad/gestion',403,buyer.token);
  const {advertiser}=await call('/api/publicidad/anunciantes',200,operator,{name:'Comercio de ensayo '+nonce,active:true});
  await call('/api/publicidad/anunciantes',200,operator,{id:advertiser.id,name:'Comercio ficticio '+nonce,active:true});
  const campaign={advertiserId:advertiser.id,text:'Campaña ficticia',startsAt:new Date(Date.now()-1000).toISOString(),
    endsAt:new Date(Date.now()+120000).toISOString(),active:true,priority:1000,rotationSeconds:15,audience:'ambas'};
  const adConfig=await call('/api/publicidad/gestion',200,operator);
  await call('/api/publicidad/campanas',400,operator,{...campaign,image:'data:image/svg+xml;base64,AAAA'});
  await call('/api/publicidad/campanas',400,operator,{...campaign,website:'javascript:alert(1)'});
  const {campaign:savedAd}=await call('/api/publicidad/campanas',200,operator,{...campaign,image:sampleImage,
    ...(adConfig.websiteSupported && {website:'https://campana.example.test'})});
  if(adConfig.websiteSupported) assert.equal(savedAd.sitio_web,'https://campana.example.test/');
  await call('/api/publicidad/imagen/'+savedAd.id,403,buyer.token);
  assert.equal((await call('/api/publicidad/imagen/'+savedAd.id,200,operator)).image,sampleImage);
  const activeAd=(await call('/api/publicidad/actual',200,buyer.token)).advertisement;
  assert.ok(activeAd, 'Debe haber una campaña vigente para el pasajero');
  if (activeAd.text===campaign.text) assert.equal(activeAd.image,sampleImage);
  await call('/api/viajes/accept',200,driverToken,{viaje_id:linked.id});
  assert.equal((await call('/api/publicidad/actual',200,driverToken)).advertisement,null);
  await call('/api/publicidad/campanas',200,operator,{...campaign,id:savedAd.id,active:false});
  assert.notEqual((await call('/api/publicidad/actual',200,buyer.token)).advertisement?.text,campaign.text);
  assert.ok((await call('/api/publicidad/gestion',200,operator)).campaigns.some(row=>row.id===savedAd.id&&!row.activo));
 }
 if(process.argv.includes('--web-fixture')){
  const fixturePassenger=await passenger('navegador');
  const fixtureDni='96'+crypto.randomInt(100000,999999);
  const fixtureDriver=(await call('/api/choferes/register',200,operator,{nombre:'Chofer',apellido:'Navegador',dni:fixtureDni,clave:secret,numero_movil:Number(fixtureDni.slice(2))})).chofer;
  const fixtureToken=(await call('/api/choferes/login',200,null,{dni:fixtureDni,clave:secret,lat:-33.04,lng:-61.16})).session.token;
  const fixtureTrip=(await call('/api/viajes/request',200,fixturePassenger.token,{...request,chofer_destinado_id:fixtureDriver.id,solicitud_clave:crypto.randomUUID(),destino_direccion:'Destino de laboratorio'})).viaje;
  await call('/api/viajes/accept',200,fixtureToken,{viaje_id:fixtureTrip.id});
  fs.writeFileSync('.env.pg-local/browser-007-fixture.json',JSON.stringify({passenger:[fixturePassenger.email,secret],driver:[fixtureDni,secret],operator:['operador-'+nonce+'@example.test',secret]}));
 }
 await stop();
 console.log('OK '+recorded.length+' comprobaciones HTTP, roles y autorizacion Socket.IO');
 process.exit(0);
}).catch(async e=>{await stop();console.error(e.message);console.error(JSON.stringify(recorded.slice(-3)));process.exit(1)});
