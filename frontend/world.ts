import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const paint=new Map<string,T.MeshStandardMaterial>()
const floor='#edc89a', oak='#cb8c59', ivory='#fff8ea', ink='#273755', steel='#637597',blue='#4072e6',leaf='#53aa73'
function group(parent:T.Group,x=0,y=0,z=0,r=0){
  const g=new T.Group()
  g.position.set(x,y,z); g.rotation.y=r; parent.add(g);return g
}
function add(g:T.Group, geo:T.BufferGeometry,c:string,x:number,y:number,z:number){
  if(!paint.has(c))paint.set(c,new T.MeshStandardMaterial({color:c,roughness:.84}))
  const mesh=new T.Mesh(geo,paint.get(c))
  mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;g.add(mesh)
  return mesh
}
function box(g:T.Group,c:string,x:number,y:number,z:number,w:number,h:number,d:number,r=0){
  return add(g,r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),c,x,y,z)
}
function oval(g:T.Group,c:string,x:number,y:number,z:number,w:number,h=w,d=w){
  const s=add(g,new T.SphereGeometry(1,16,12),c,x,y,z);s.scale.set(w,h,d);return s
}
function tube(g:T.Group,c:string,x:number,y:number,z:number,r:number,h:number,b=r){
  return add(g,new T.CylinderGeometry(r,b,h,20),c,x,y,z)
}
// Batch static pieces sharing a material. Actors keep their own articulated groups.
function batch(root:T.Group){
  const byMaterial=new Map<T.Material,T.BufferGeometry[]>()
  root.updateMatrixWorld(true)
  const inverse=root.matrixWorld.clone().invert()
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    const geo=o.geometry.index ? o.geometry.toNonIndexed():o.geometry
    geo.applyMatrix4(inverse.clone().multiply(o.matrixWorld))
    if(!byMaterial.has(o.material))byMaterial.set(o.material,[])
    byMaterial.get(o.material)!.push(geo)
  })
  root.clear()
  byMaterial.forEach((list,m)=>{
    const obj=new T.Mesh(mergeGeometries(list),m)
    obj.castShadow=obj.receiveShadow=true;root.add(obj)
  })
}
function plant(g:T.Group,x:number,y:number,z:number,s=1){
  const a=group(g,x,y,z);a.scale.setScalar(s)
  tube(a,ivory,0,.24,0,.34,.48,.26);tube(a,'#9c7752',0,.49,0,.29,.02)
  for(let i=0;i<9;i++){
    const b=group(a,0,.46,0,i*2.4)
    const h=.55+(i%3)*.18
    const c=['#298767',leaf,'#81bc5d'][i%3]
    oval(b,c,.16,h*.64,0,.115,h*.7,.16).rotation.z=-(.26+i%3*.18)
    oval(b,c,.36,h*.8,.02,.21,.32,.11).rotation.z=-.9
  }
}
const books=[blue,'#e69a51','#408f94','#d57060','#829eca',ivory]
function library(g:T.Group,x:number,y:number,z:number,n=6){
  for(let i=0;i<n;i++){
    const h=.32+.055*(i%4)
    box(g,books[i%6],x+i*.126,y+h/2,z,.11,h,.24,.012)
    box(g,ivory,x+i*.126,y+.11,z+.121,.078,.025,.012)
  }
}
function windowWall(g:T.Group){
  const a=group(g,-5.16,0,0,Math.PI/2)
  box(a,'#c5d9ed',0,1.74,0,7.58,3.5,.23,.06)
  for(const x of [-2.12,0,2.12]){
    box(a,ivory,x,2.03,.13,2.06,2.53,.12,.045)
    box(a,'#9ddaff',x,2.02,.2,1.87,2.32,.045)
    oval(a,'#e5f6ff',x-.3,2.69,.23,.44,.11,.022)
    oval(a,'#e5f6ff',x-.18,2.77,.23,.22,.13,.021)
    for(let i=0;i<5;i++){
      const h=.4+((i*3+Math.round(x+3))%5)*.16
      box(a,['#7eadd9','#aec7eb','#8bb9de'][i%3],x-.75+i*.37,.88+h/2,.24,.36,h,.03)
    }
    box(a,ivory,x,2,.267,.06,2.31,.055)
    box(a,ivory,x,2.3,.27,1.88,.065,.05)
    for(let j=0;j<3;j++)box(a,'#f6fcff',x,3.18-.092*j,.27,1.97,.065,.14)
  }
  box(a,ivory,0,.82,.28,6.62,.12,.5,.035)
  box(a,'#97afc9',0,.12,.11,7.52,.23,.1)
  box(a,'#dceaff',0,3.49,0,7.61,.1,.29,.036)
  plant(a,-2.72,.9,.32,.36);plant(a,1.3,.9,.32,.32)
}
function backWall(g:T.Group){
  box(g,'#dce9f6',0,1.74,-3.68,10.5,3.5,.23,.06)
  box(g,'#edf5ff',0,3.49,-3.68,10.55,.1,.29,.03)
  box(g,'#a1b7ca',0,.1,-3.54,10.36,.2,.08)
  const shelf=group(g,-3.79,0,-3.19)
  box(shelf,oak,0,.59,0,1.94,1.18,.66,.06)
  for(const i of [-1,1]){
    box(shelf,ivory,i*.46,.58,.335,.89,1.03,.065,.03)
    box(shelf,steel,i*.14,.83,.375,.06,.06,.03)
  }
  plant(shelf,-.58,1.2,0,.55);library(shelf,-.13,1.2,.07)
  box(shelf,floor,0,2.29,0,1.94,.105,.5,.02)
  library(shelf,-.83,2.35,0,7);plant(shelf,.57,2.35,.03,.46)
  // Project board with a drawn flow and colored notes.
  const board=group(g,-.72,2.04,-3.49)
  box(board,steel,0,0,0,3.37,1.92,.17,.055)
  box(board,'#fbfffe',0,0,.083,3.25,1.8,.064,.03)
  box(board,blue,-.87,.59,.128,1.04,.085,.02)
  for(let i=0;i<3;i++){
    const y=i===1?-.31:.08
    box(board,['#8cbeff','#9dd9cd','#bda8f2'][i],i*.84-.89,y,.13,.59,.36,.03,.025)
    if(i<2)box(board,steel,-.47+i*.84,-.12,.129,.48,.036,.024).rotation.z=i?.55:-.55
  }
  for(let j=0;j<3;j++)box(board,['#f4bd5c','#f18d7c','#ffda68'][j],1.19,.55-.37*j,.139,.25,.27,.03).rotation.z=(j-1)*.13
  box(board,steel,0,-.94,.16,2.99,.075,.23)
  box(board,blue,.6,-.85,.21,.36,.05,.045)
  // Wall clock
  const clock=group(g,1.59,2.72,-3.48)
  for(const [r,z,c] of [[.416,0,ink],[.36,.08,'#fffaf1']] as const)
    tube(clock,c,0,0,z,r,.11).rotation.x=Math.PI/2
  box(clock,ink,0,.123,.15,.035,.26,.02)
  box(clock,ink,.075,-.056,.15,.22,.037,.025).rotation.z=-.63
  const rack=group(g,3.59,0,-3.17)
  box(rack,'#cc9865',0,.88,0,2.28,1.76,.68,.04)
  box(rack,'#966845',0,.94,.32,2.1,1.41,.03)
  for(const y of [.24,.94,1.68])box(rack,floor,0,y,.36,2.12,.09,.16)
  for(const x of [-.4,.37])box(rack,floor,x,.94,.32,.08,1.46,.18)
  library(rack,-.26,1,.48,5);library(rack,-.96,.3,.48,4);library(rack,.49,.3,.48,4)
  for(const [x,y] of [[-.72,1.22],[.02,.49],[.74,1.22]]){
    box(rack,ivory,x,y,.44,.5,.38,.39,.035);box(rack,steel,x,y+.046,.64,.17,.05,.025)
  }
  plant(rack,-.83,1.79,.07,.56)
  const art=group(rack,.24,2.39,-.17)
  box(art,ivory,0,0,0,1.35,1.19,.11,.03)
  box(art,blue,0,0,.064,1.18,1.02,.04)
  oval(art,'#ffda79',.23,.19,.092,.19,.19,.03)
  for(let i=0;i<3;i++)box(art,'#a5d8ff',-.4+.3*i,-.22,.1,.24,.48-i*.12,.03).rotation.z=-.28
}
export const desks=[[-3.14,-1.8,.38],[.68,-1.92,.32],[-1.95,1.44,.28],[3.47,1.12,.28]]
export const tones=[blue,'#9569df','#279e8b','#f29c44']
function desk(g:T.Group,i:number){
  const [x,z,r]=desks[i],a=group(g,x,0,z,r)
  const b=group(a,0,0,.87)
  for(const x of [-1.04,1.04]){
    for(const z of [-.39,.39])box(b,'#edf2f7',x,.45,z,.107,.91,.105,.024)
    box(b,steel,x,.08,0,.145,.075,.95,.024)
  }
  box(b,oak,0,.87,0,2.42,.12,1.09,.049)
  box(b,'#ffda9d',0,.935,0,2.45,.117,1.13,.049)
  box(b,'#4f6788',0,1,-.075,1.39,.03,.61,.019)
  box(b,ivory,-.03,1.026,-.21,.69,.043,.22,.021)
  oval(b,ivory,.48,1.05,-.23,.084,.043,.112)
  box(b,ink,0,1.205,.216,.116,.41,.12,.02)
  box(b,ink,0,1.04,.21,.52,.055,.24,.025)
  const mon=group(b,0,1.37,.25)
  mon.rotation.x=-.08; mon.scale.y=.84
  box(mon,'#293956',0,0,0,1.13,.69,.107,.046)
  box(mon,'#556984',0,0,.042,1.09,.665,.078,.043)
  box(mon,'#a5c2db',0,.03,.087,.132,.106,.017,.008)
  box(mon,'#79c5fc',0,0,-.056,1.024,.59,.018)
  if(i%2===0)plant(b,-.918,1,0,.34)
  else for(let j=0;j<3;j++)box(b,books[(i+j)%5],-.905,1.035+j*.067,.06,.35,.063,.48,.015)
  tube(b,tones[i],.87,1.13,-.108,.112,.25);tube(b,'#773c21',.87,1.257,-.108,.088,.008)
  box(b,tones[i],.999,1.14,-.108,.105,.135,.05,.022)
  const chair=group(a,0,0,-.066)
  tube(chair,ink,0,.34,0,.069,.5)
  for(let j=0;j<5;j++){
    const base=group(chair,0,0,0,j*1.256)
    box(base,ink,0,.146,.207,.086,.07,.44,.02);oval(base,ink,0,.088,.397,.059,.085,.079)
  }
  box(chair,tones[i],0,.68,0,.82,.155,.74,.07)
  box(chair,tones[i],0,1.01,-.34,.83,.81,.17,.08)
}
export function buildRoom(){
  const g=new T.Group()
  box(g,'#94aac7',0,-.32,0,10.65,.38,7.83,.14)
  box(g,'#f3f6fd',0,-.173,0,10.7,.31,7.88,.115)
  box(g,'#ca9464',0,-.05,0,10.56,.14,7.75,.04)
  for(let i=0;i<16;i++){
    const z=-3.6+i*.48
    box(g,['#f4cf9b','#f4c795','#f7d1a3','#f7d4a9'][i%4],0,.018,z,10.54,.06,.469,.008)
    for(let j=0;j<3;j++)box(g,'#dfae7c',-4.85+(i*1.43)%2.7+j*3.51,.049,z,.013,.002,.46)
  }
  windowWall(g);backWall(g)
  box(g,'#809dc5',-.035,.059,.3,4.71,.038,4.64,.018)
  box(g,'#a4bcda',-.035,.08,.3,4.58,.012,4.51)
  for(let j=0;j<4;j++)desk(g,j)
  plant(g,4.49,.055,-1.86,1.17);plant(g,-4.43,.055,2.85,1.2)
  plant(g,4.56,.055,3.05,.78)
  const bench=group(g,-4.56,0,.54,Math.PI/2)
  box(bench,'#4f87ba',0,.43,0,2.47,.69,1,.13)
  box(bench,'#6ba2ce',0,.57,-.41,2.5,.99,.28,.11)
  for(const i of [-1,1]){
    box(bench,'#8abbe4',i*.54,.77,.07,1.03,.227,.835,.084)
    box(bench,'#699dcf',i*1.184,.6,0,.24,.76,1.02,.092)
  }
  box(bench,'#ffb44f',-.69,1.07,-.06,.63,.6,.19,.08).rotation.z=.28
  const t=group(g,1.27,0,2.81)
  tube(t,ivory,0,.43,0,.116,.78);tube(t,ivory,0,.11,0,.462,.08)
  tube(t,floor,0,.81,0,.86,.106);tube(t,ivory,0,.864,0,.86,.044)
  plant(t,.29,.89,.056,.32)
  box(t,blue,-.27,.93,.03,.45,.068,.57,.035).rotation.y=.25
  for(const x of [-1.1,1.09]){
    tube(t,'#3d5374',x,.29,0,.23,.426,.265);tube(t,'#eca447',x,.51,0,.375,.17)
  }
  batch(g)
  return g
}
export function avatar(i:number){
  const body=new T.Group(), head=group(body,0,1.48,.008)
  const skin=['#ffcd9c','#ffdbbd','#ca885d','#ffce97'][i],hair=['#373248','#6a3825','#282b39','#ab5128'][i]
  const color=tones[i]
  box(body,color,0,.958,0,.706,.75,.543,.207)
  box(body,ivory,0,1.206,.247,.25,.14,.064,.03)
  box(head,skin,0,0,0,.965,.862,.835,.315)
  box(head,hair,0,.153,-.095,1.034,.819,.881,.298)
  for(const side of [-1,1]){
    oval(head,skin,side*.46,-.043,.032,.105,.123,.103)
    oval(head,side>0?'#ef9583':'#ee9780',side*.283,-.129,.392,.065,.031,.019)
    oval(head,'#211e32',side*.192,-.024,.414,.043,.078,.026)
    oval(head,'#fff',side*.192-.01,-.004,.439,.012)
    box(head,hair,side*.193,.106,.42,.124,.03,.022,.009).rotation.z=-side*.1
    if(i===0||i===3){
      const glasses=add(head,new T.TorusGeometry(.139,.018,6,24),ink,side*.187,-.026,.44)
      glasses.scale.set(1.09,.904,1)
      box(head,ink,0,0,.44,.088,.03,.02)
    }
    if(i===1)box(head,hair,side*.436,-.065,-.036,.165,.77,.59,.079)
  }
  const smile=add(head,new T.TorusGeometry(.076,.014,6,16,1.99),hair,0,-.132,.421)
  smile.rotation.z=-2.56
  for(let j=0;j<5;j++){
    const h=oval(head,hair,-.36+.178*j,.308+Math.sin(j*2+i)*.042,.261,.161,.188,.182)
    h.rotation.z=.3
  }
  if(i===1)oval(head,hair,.203,.544,-.188,.266,.252,.264)
  if(i===2)for(let j=0;j<7;j++)oval(head,hair,Math.sin(j)*.36,.437,Math.cos(j)*.25,.199)
  if(i===3)oval(head,hair,-.23,.44,.155,.355,.229,.22)
  const arms=[],legs=[]
  for(const side of [-1,1]){
    const arm=group(body,side*.343,1.118,0)
    oval(arm,color,0,-.192,0,.132,.274,.132)
    oval(arm,skin,0,-.45,.054,.119,.126,.127)
    const leg=group(body,side*.194,.696,0)
    box(leg,ink,0,-.251,0,.269,.569,.282,.103)
    box(leg,ivory,0,-.56,.069,.28,.239,.439,.083)
    legs.push(leg);arms.push(arm)
  }
  batch(head)
  return {body,head,arms,legs}
}
