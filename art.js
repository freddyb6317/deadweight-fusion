const art=(bay)=>{
let a='',n=bay;
const P=(x,y,z)=>[260+(x-y)*.866,136+(x+y)*.37-z],pt=v=>P(...v).join(','),poly=(v,c,w=.8)=>a+='<polygon points="'+v.map(pt).join(' ')+'" fill="'+c+'" stroke="#15252b" stroke-width="'+w+'" stroke-linejoin="round"/>',line=(v,c='#17262d',w=1)=>a+='<polyline points="'+v.map(pt).join(' ')+'" stroke="'+c+'" fill="none" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round"/>',oval=(x,y,z,r,c)=>{let [u,v]=P(x,y,z);a+='<ellipse cx="'+u+'" cy="'+v+'" rx="'+r+'" ry="'+r*.427+'" fill="'+c+'" stroke="#17262d"/>'};
let silver=['#dae3dd','#728989','#435859'],iron=['#607678','#314246','#172831'],yellow=['#ffdb82','#f8ac32','#b46519'],white=['#f5f0de','#bbbeb0','#889693'],black=['#3a4b4f','#152226','#0f181d'];
function box(x,y,z,l,b,h,C=silver){
let t=x+l,r=y+b,k=z+h;
poly([[x,r,z],[t,r,z],[t,r,k],[x,r,k]],C[1]);poly([[t,r,z],[t,y,z],[t,y,k],[t,r,k]],C[2]);poly([[x,y,k],[t,y,k],[t,r,k],[x,r,k]],C[0]);
}
function cyl(x,y,z,r,h,c='steel'){
let [u,v]=P(x,y,z),f=r*.427;
a+='<path d="M'+(u-r)+' '+(v-h)+'v'+h+'a'+r+' '+f+' 0 0 0 '+(2*r)+' 0v-'+h+'Z" fill="url(#'+c+n+')" stroke="#18292c"/>';oval(x,y,z+h,r,'#ced9d4')
}
if(n==='floor'){
for(let x of [-89,78])for(let y of [-82,70]){cyl(x,y,-13,11,15);box(x-13,y-9,1,26,18,10,yellow)}
box(-107,-100,11,214,193,16,iron);box(-108,-101,27,216,195,6,silver)
for(let i=-96;i<100;i+=10)for(let j=-90;j<90;j+=12)line([[i,j,33],[i+3,j+(i%20===-16?3:-3),33]],'#839696',1.3)
for(let x of [-92,92])for(let y of [-88,80])oval(x,y,33,3,'#394b4f')
box(-43,-26,33,86,59,33,yellow);box(-36,-20,66,72,47,4,yellow);
line([[-20,0,70],[-20,0,83],[20,0,83],[20,0,70]],'#263638',8);line([[-20,0,70],[-20,0,83],[20,0,83],[20,0,70]],'#d48b24',4)
line([[-107,82,18],[-155,82,0],[-165,60,0],[-166,4,0],[-147,-8,0]],'#18272c',4)
box(-158,-20,0,30,24,6);box(-148,-10,6,6,6,91);box(-177,-14,90,64,15,37);box(-173,1,94,56,2,29,black);line([[-165,4,109],[-141,4,109]],'#90f9c6',4)
}else if(n==='truck'){
box(-180,-49,-17,360,98,12,iron)
for(let i=-180;i<180;i+=120){box(i,-49,-5,119,98,8,silver);box(i,46,3,119,4,4,yellow)}
box(-121,-25,22,238,50,10,black)
for(let x of [-95,-56,82])for(let y of [-26,31]){
let [u,v]=P(x,y,21);for(let [r,c] of [[19,'#121d23'],[16,'#263238'],[11,'#9daaa7'],[7,'#34454c'],[4,'#b8c3bd']])a+='<ellipse cx="'+u+'" cy="'+v+'" rx="'+r*.84+'" ry="'+r+'" fill="'+c+'"/>'}
box(-130,-34,40,160,68,48,yellow);box(-135,-36,88,172,72,5,iron);box(-130,-30,93,160,60,1,black)
for(let i=-126;i<30;i+=24)box(i,34,40,4,3,49,yellow)
box(39,-32,36,50,64,60,white);box(40,-33,60,46,67,30,iron);box(42,34,62,37,1,26,black)
box(88,-30,34,41,60,24,yellow);box(127,-22,27,4,44,30,iron);for(let i=-20;i<20;i+=5)line([[132,i,30],[132,i,54]],'#bfcdca',1.7)
box(124,-33,20,12,66,8);box(122,22,38,10,9,8,white);box(122,-31,38,10,9,8,white);cyl(33,29,37,4,77)
}else if(n==='tank'){
for(let [x,y] of [[-41,-42],[58,0],[-20,56]]){box(x-12,y-11,-49,24,22,5,iron);box(x-9,y-8,-44,18,16,11,yellow);cyl(x,y,-33,6,53)}
cyl(0,0,4,68,93);cyl(0,0,7,70,4);cyl(0,0,91,70,4);oval(0,0,97,58,'#a8bab8');cyl(0,0,97,19,9);cyl(0,0,106,12,23,'gold')
line([[0,0,4],[0,0,-30],[103,0,-30],[111,0,-23],[111,0,75]],'#223238',10);line([[0,0,4],[0,0,-30],[103,0,-30],[111,0,-23],[111,0,75]],'#becbc6',6)
line([[-40,8,98],[-40,8,114],[-126,8,114],[-126,8,-20]],'#344549',13);line([[-40,8,98],[-40,8,114],[-126,8,114],[-126,8,-20]],'#bbc9c7',8);cyl(-126,8,64,10,6,'gold')
box(16,63,34,28,10,30,iron);box(19,73,46,22,2,12,yellow)
}else{
box(-100,-25,0,183,50,34,silver);box(-93,-14,34,29,28,3,iron);box(48,-14,34,28,28,3,iron)
for(let x of [-77,62])oval(x,0,37,8,'#14242a')
for(let x of [-46,22]){let [u,v]=P(x,25,17);a+='<ellipse cx="'+u+'" cy="'+v+'" rx="10" ry="13" fill="#15252b"/>'}
box(-26,25,8,31,1,17,yellow)
a+='<path d="M172 99C57 42 69 175 141 189S289 225 324 174" fill="none" stroke="#142026" stroke-width="6"/><g transform="translate(302 43) rotate(15 45 70)" stroke="#1c2c32" stroke-width="3"><rect x="4" y="6" width="88" height="146" rx="12" fill="#99591d"/><rect width="88" height="146" rx="12" fill="#fdb444"/><rect x="7" y="8" width="74" height="129" rx="7" fill="#34454b"/><rect x="12" y="18" width="64" height="33" rx="3" fill="#cbd7bc"/><text x="69" y="41" text-anchor="end" fill="#162b28" font-size="19" stroke="none" font-family="monospace">10.00</text><circle cx="44" cy="87" r="24" fill="#16232b"/><path d="M34 101L53 72" stroke="#bcc6c6" stroke-width="8"/><circle cx="25" cy="124" r="6"/><circle cx="61" cy="124" r="6" fill="#fd5135"/></g><path d="M351 177C343 253 195 226 162 174" fill="none" stroke="#c9452b" stroke-width="4"/>';
}
return '<svg aria-hidden="true" viewBox="0 '+({floor:-72,truck:-54,tank:-64,lab:-28}[bay])+' 520 320"><defs>'+['steel','gold'].map((k,i)=>'<linearGradient id="'+k+n+'">'+(i?['#aa681b','#ffd577','#e68a20']:['#52656a','#f6f7f1','#91a6a6','#526469','#91a6a6']).map((c,j,z)=>'<stop offset="'+j/(z.length-1)+'" stop-color="'+c+'"/>').join('')+'</linearGradient>').join('')+'</defs><g>'+a+'</g></svg>'
}
