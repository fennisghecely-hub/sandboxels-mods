
(function () {
"use strict";

// ==========================================
// ADVANCED WEATHER V7
// EXTREME WEATHER UNIVERSE
// SCTI & MFT RESEARCH EDITION
// ==========================================

if (window.WX7) return;

const C = {
    resolution: 128,
    layers: 8,
    particleBudget: 100000,
    adaptive: true,
    spawnRate: 350,
    temperature: 32,
    dewpoint: 25,
    cape: 4500,
    cin: 20,
    shear: 65,
    srh: 350,
    sst: 30,
    pressure: 1013,
    latitude: 35,
    season: 0,
    hour: 15,
    enso: 0,
    maxWind: 500,
    scale: 25,
    maxStorms: 8,
    automatic: true,
    destruction: true,
    sound: false,
    running: true
};

const W = window.WX7 = {
    config: C,
    storms: new Set(),
    particles: new Set(),
    vehicles: new Set(),
    probes: new Set(),
    history: [],
    damage: [],
    keys: {},
    missions: new Set(),
    score: 0,
    frame: 0,
    fps: 60,
    effectiveBudget: 100000,
    selectedVehicle: null
};

const clamp = (v,a,b) =>
    Math.max(a,Math.min(b,v));

const rand = (a,b) =>
    a+Math.random()*(b-a);

const pick = a =>
    a[Math.floor(Math.random()*a.length)];

const TAU = Math.PI*2;

function dimensions(){
    return {
        w: typeof width !== "undefined" ? width : 100,
        h: typeof height !== "undefined" ? height : 100
    };
}

function inside(x,y){
    const d=dimensions();
    return x>=0 && y>=0 && x<d.w && y<d.h;
}

function at(x,y){
    if(!inside(x,y)) return null;
    return pixelMap[x] && pixelMap[x][y];
}

function empty(x,y){
    return inside(x,y) && !at(x,y);
}

function alive(p){
    return p && at(p.x,p.y)===p;
}

function put(id,x,y){
    x=Math.round(x);
    y=Math.round(y);
    if(!elements[id] || !empty(x,y)) return null;
    createPixel(id,x,y);
    return at(x,y);
}

function remove(p){
    if(alive(p)) deletePixel(p.x,p.y);
}

function award(id,points){
    if(W.missions.has(id)) return;
    W.missions.add(id);
    W.score+=points;
}

// ==========================================
// PERFORMANCE ENGINE
// ==========================================

let lastFrame=performance.now();
let lastAdapt=lastFrame;

function performanceLoop(now){
    const dt=now-lastFrame;
    lastFrame=now;

    if(dt>0){
        W.fps=W.fps*0.94+
            Math.min(120,1000/dt)*0.06;
    }

    if(now-lastAdapt>1500){
        lastAdapt=now;

        const d=dimensions();
        const capacity=d.w*d.h;

        if(C.adaptive){
            if(W.fps<22){
                W.effectiveBudget*=0.70;
            }else if(W.fps<35){
                W.effectiveBudget*=0.90;
            }else if(W.fps>48){
                W.effectiveBudget+=1000;
            }
        }else{
            W.effectiveBudget=C.particleBudget;
        }

        W.effectiveBudget=Math.floor(
            clamp(
                W.effectiveBudget,
                100,
                Math.min(C.particleBudget,capacity)
            )
        );
    }

    requestAnimationFrame(performanceLoop);
}

requestAnimationFrame(performanceLoop);

let spawnCounter=0;
let spawnTick=-1;

function particle(id,x,y,life){
    const tick=typeof pixelTicks!=="undefined"
        ?pixelTicks:W.frame;

    if(tick!==spawnTick){
        spawnTick=tick;
        spawnCounter=0;
    }

    const rate=C.adaptive && W.fps<30
        ?Math.max(10,C.spawnRate*0.2)
        :C.spawnRate;

    if(spawnCounter>=rate) return null;

    if(W.particles.size>=W.effectiveBudget)
        return null;

    const p=put(id,x,y);

    if(p){
        p.wxLife=life||80;
        W.particles.add(p);
        spawnCounter++;
    }

    return p;
}

function cleanup(){
    for(const p of W.particles){
        if(!alive(p)) W.particles.delete(p);
    }

    for(const group of [
        W.storms,W.vehicles,W.probes
    ]){
        for(const p of group){
            if(!alive(p)) group.delete(p);
        }
    }

    if(W.particles.size>W.effectiveBudget){
        let excess=W.particles.size-
            W.effectiveBudget;

        for(const p of W.particles){
            if(excess--<=0) break;
            remove(p);
            W.particles.delete(p);
        }
    }
}

// ==========================================
// LAYERED ATMOSPHERIC GRID
// ==========================================

const fields=[
    "t","q","p","u","v","w","z",
    "rain","cloud"
];

let G=null;

function saturation(t){
    return 6.112*Math.exp(
        17.67*t/(t+243.5)
    );
}

function humidity(){
    return clamp(
        100*saturation(C.dewpoint)/
        saturation(C.temperature),0,100
    );
}

function lcl(){
    return Math.max(
        0,125*(C.temperature-C.dewpoint)
    );
}

function potential(){
    return clamp(
        (C.cape/1500)*
        (C.shear/40)*
        (C.srh/150)*
        clamp((2000-lcl())/1000,0,1.5)*
        clamp(1-C.cin/250,0,1),
        0,20
    );
}

function initializeGrid(){
    const n=C.resolution;
    const layers=C.layers;
    const total=n*n*layers;

    G={
        n,layers,
        a:{},b:{},
        terrain:new Float32Array(n*n),
        ocean:new Uint8Array(n*n),
        sst:new Float32Array(n*n),
        cu:new Float32Array(n*n),
        cv:new Float32Array(n*n)
    };

    for(const f of fields){
        G.a[f]=new Float32Array(total);
        G.b[f]=new Float32Array(total);
    }

    for(let y=0;y<n;y++){
        const lat=90-y/(n-1)*180;

        for(let x=0;x<n;x++){
            const k=y*n+x;

            const land=
                Math.sin(x/n*TAU*2)+
                Math.cos(y/n*TAU*3)+
                Math.sin((x+y)/n*TAU*4)*0.4;

            G.ocean[k]=land<0.2?1:0;
            G.terrain[k]=G.ocean[k]
                ?0:Math.max(0,land*650);

            G.sst[k]=clamp(
                C.sst-Math.abs(lat)*0.32,
                -2,35
            );

            for(let l=0;l<layers;l++){
                const i=l*n*n+k;
                const altitude=l*1500;

                G.a.t[i]=C.temperature-
                    Math.abs(lat)*0.35-
                    altitude*0.0065;

                G.a.q[i]=humidity()/100*
                    Math.exp(-l*0.3);

                G.a.p[i]=C.pressure*
                    Math.exp(-altitude/8500);

                G.a.u[i]=Math.sin(lat/90*Math.PI*3)*8+
                    l*C.shear*0.13;

                G.a.v[i]=Math.cos(lat/90*Math.PI)*2;
            }
        }
    }
}

initializeGrid();

function index(x,y,l){
    const n=G.n;
    x=(x+n)%n;
    y=clamp(y,0,n-1);
    l=clamp(l,0,G.layers-1);
    return l*n*n+y*n+x;
}

function gridLocation(px,py,l=0){
    const d=dimensions();

    return index(
        clamp(Math.floor(px/d.w*G.n),0,G.n-1),
        clamp(Math.floor(py/d.h*G.n),0,G.n-1),
        l
    );
}

function updateAtmosphere(){
    const n=G.n;
    const a=G.a,b=G.b;
    const stride=C.adaptive && W.fps<30?2:1;

    for(let l=0;l<G.layers;l++){
        for(let y=0;y<n;y++){
            const lat=90-y/(n-1)*180;
            const cor=Math.sin(lat*Math.PI/180)*0.012;

            const solar=Math.cos(
                (lat-23.4*Math.sin(C.season*TAU/365))*
                Math.PI/180
            );

            for(let x=0;x<n;x++){
                const i=index(x,y,l);

                if((x+y+W.frame)%stride!==0){
                    for(const f of fields)
                        b[f][i]=a[f][i];
                    continue;
                }

                const e=index(x+1,y,l);
                const w=index(x-1,y,l);
                const s=index(x,y+1,l);
                const nn=index(x,y-1,l);
                const below=index(x,y,l-1);
                const above=index(x,y,l+1);
                const k=y*n+x;

                const dpdx=(a.p[e]-a.p[w])*0.5;
                const dpdy=(a.p[s]-a.p[nn])*0.5;

                const div=(
                    a.u[e]-a.u[w]+
                    a.v[s]-a.v[nn]
                )*0.5;

                const vort=(
                    a.v[e]-a.v[w]-
                    a.u[s]+a.u[nn]
                )*0.5;

                const jet=
                    Math.exp(
                        -Math.pow(
                            (Math.abs(lat)-35)/12,2
                        )
                    )*l*5;

                const drag=l===0
                    ?0.96-G.terrain[k]*0.00002
                    :0.995;

                b.u[i]=clamp(
                    (a.u[i]-dpdx*0.06+
                    cor*a.v[i]+jet*0.01)*drag,
                    -150,150
                );

                b.v[i]=clamp(
                    (a.v[i]-dpdy*0.06-
                    cor*a.u[i])*drag,
                    -150,150
                );

                const sx=Math.round(
                    x-a.u[i]*0.025
                );

                const sy=Math.round(
                    y-a.v[i]*0.025
                );

                const src=index(sx,sy,l);

                const heating=l===0
                    ?solar*0.02+
                    Math.cos((C.hour-14)*TAU/24)*0.03
                    :0;

                const lift=clamp(
                    a.w[i]*0.90-div*0.1+
                    (a.t[below]-a.t[i])*0.015+
                    G.terrain[k]*0.00003,
                    -25,80
                );

                const evaporation=
                    l===0 && G.ocean[k]
                    ?Math.max(0,G.sst[k]-15)*0.0003
                    :0;

                const moisture=clamp(
                    a.q[src]+evaporation+
                    (a.q[below]-a.q[i])*0.01,
                    0,1.5
                );

                const condensation=Math.max(
                    0,moisture-0.78+
                    Math.max(0,lift)*0.008
                );

                b.t[i]=clamp(
                    a.t[src]+heating+
                    condensation*0.08-
                    lift*0.002,
                    -95,65
                );

                b.q[i]=clamp(
                    moisture-condensation*0.02,
                    0,1.5
                );

                b.p[i]=clamp(
                    a.p[i]-div*0.02+
                    (a.p[above]+a.p[below]-
                    2*a.p[i])*0.0002,
                    150,1080
                );

                b.w[i]=lift;
                b.z[i]=vort;
                b.cloud[i]=clamp(
                    a.cloud[i]*0.97+
                    condensation*0.08,0,1
                );

                b.rain[i]=clamp(
                    a.rain[i]*0.95+
                    condensation*0.1,0,1
                );

                if(l===0 && G.ocean[k]){
                    G.cu[k]=a.u[i]*0.025;
                    G.cv[k]=a.v[i]*0.025;

                    G.sst[k]=clamp(
                        G.sst[k]+
                        (C.sst-G.sst[k])*0.0002+
                        C.enso*0.0001,
                        -2,35
                    );
                }
            }
        }
    }

    G.a=b;
    G.b=a;
}

// ==========================================
// VISUAL WEATHER PARTICLES
// ==========================================

const visuals={
    cloud:["#92999e","#626c75","#bac2c7"],
    funnel:["#626262","#858585","#484848"],
    vortex:["#343434","#686868","#aaaaaa"],
    debris:["#594b3c","#76624c","#8b7963"],
    rainband:["#6888a4","#405c79"],
    dust:["#b59a70","#9c7952"],
    eyewall:["#dddddd","#aaaaaa"],
    lightning:["#ffffff","#ffff99"],
    snow:["#ffffff","#dceeff"],
    hail:["#d8e6ee","#aabccc"]
};

for(const [name,colors] of Object.entries(visuals)){
    elements["wx7_"+name]={
        color:colors,
        category:"weather",
        hidden:true,
        behavior:behaviors.WALL,
        state:"gas",
        density:1,
        excludeRandom:true,

        tick(p){
            if(p.wxLife===undefined) p.wxLife=50;
            p.wxLife--;

            if(p.wxLife<=0){
                W.particles.delete(p);
                remove(p);
                return;
            }

            if(name==="debris" || name==="dust"){
                if(Math.random()<0.25){
                    tryMove(
                        p,
                        p.x+Math.round(rand(-1,1)),
                        p.y-1
                    );
                }
            }

            if(["snow","hail","rainband"].includes(name)){
                if(Math.random()<0.65)
                    tryMove(p,p.x,p.y+1);
            }
        }
    };
}

// ==========================================
// MATERIAL RESISTANCE & DAMAGE
// ==========================================

const resistance={
    sand:35,dust:25,water:25,
    plant:55,grass:55,wood:95,
    glass:65,brick:145,
    concrete:180,steel:250,
    metal:220,wall:190,
    rock:200,
    wx7_road:170,
    wx7_house:105,
    wx7_barn:85,
    wx7_skyscraper:210,
    wx7_bridge:195,
    wx7_powerline:90,
    wx7_shelter:320,
    wx7_station:180
};

const fragments={
    wood:"sawdust",
    glass:"glass_shard",
    brick:"sand",
    concrete:"gravel",
    rock:"gravel",
    wall:"gravel",
    wx7_house:"wood",
    wx7_barn:"wood",
    wx7_skyscraper:"metal",
    wx7_bridge:"metal",
    wx7_powerline:"metal",
    wx7_road:"gravel",
    wx7_station:"brick"
};

function damagePixel(p,wind){
    if(!C.destruction || !alive(p)) return;

    if(W.storms.has(p) ||
       W.particles.has(p) ||
       W.vehicles.has(p) ||
       W.probes.has(p)) return;

    const r=resistance[p.element]||110;

    if(wind>r &&
       Math.random()<clamp((wind-r)/500,0,0.6)){

        W.damage.push({
            x:p.x,y:p.y,
            wind:Math.round(wind),
            material:p.element,
            tick:W.frame
        });

        if(W.damage.length>10000)
            W.damage.shift();

        const f=fragments[p.element];

        if(f && elements[f]){
            changePixel(p,f);
        }else if(wind>r*1.7){
            remove(p);
        }else{
            tryMove(
                p,p.x+Math.round(rand(-2,2)),
                p.y-1
            );
        }
    }
}

function ground(x,y){
    const d=dimensions();
    x=clamp(Math.round(x),0,d.w-1);

    for(let yy=Math.max(0,y+1);yy<d.h;yy++){
        const p=at(x,yy);

        if(p &&
           !W.particles.has(p) &&
           !W.storms.has(p) &&
           elements[p.element] &&
           elements[p.element].state==="solid")
            return yy-1;
    }

    return d.h-2;
}

// ==========================================
// TORNADO PHYSICS
// ==========================================

const shapes={
    rope:[5,2],
    cone:[30,5],
    stovepipe:[24,22],
    wedge:[70,60],
    multi_vortex:[60,48],
    drill_bit:[8,5]
};

function ef(w){
    if(w<65) return "Below EF0 range";
    if(w<=85) return "EF0";
    if(w<=110) return "EF1";
    if(w<=135) return "EF2";
    if(w<=165) return "EF3";
    if(w<=200) return "EF4";
    return "EF5";
}

function category(w){
    if(w<39) return "Depression";
    if(w<74) return "Tropical storm";
    if(w<96) return "Category 1";
    if(w<111) return "Category 2";
    if(w<130) return "Category 3";
    if(w<157) return "Category 4";
    return "Category 5";
}

function vortexWind(s,x,y){
    const dx=x-s.x;
    const dy=y-s.y;
    const r=Math.max(1,Math.hypot(dx,dy));

    const core=Math.max(3,s.radius||20);

    const speed=(s.wind||0)*
        (r<core?r/core:Math.pow(core/r,0.8));

    return {
        speed,
        u:-dy/r*speed-dx/r*speed*0.2,
        v:dx/r*speed-dy/r*speed*0.2
    };
}

function environment(x,y){
    const i=gridLocation(x,y);

    let wind=0,u=0,v=0;

    for(const s of W.storms){
        if(!alive(s)) continue;

        const f=vortexWind(s,x,y);

        if(f.speed>wind) wind=f.speed;
        u+=f.u;
        v+=f.v;
    }

    return {
        wind,
        u,v,
        pressure:G.a.p[i]-
            Math.min(120,wind*wind*0.00045),
        temperature:G.a.t[i],
        humidity:clamp(G.a.q[i]*100,0,100)
    };
}

function funnelShape(s){
    if(s.fixedShape) return s.fixedShape;
    if(s.wind<85) return "rope";
    if(s.wind<125) return "cone";
    if(s.wind<170) return "stovepipe";
    if(s.wind<210) return "wedge";
    return "multi_vortex";
}

function drawFunnel(s){
    if(s.wind<35) return;

    const shape=funnelShape(s);
    const profile=shapes[shape];
    const gy=ground(s.x,s.y);

    const length=Math.max(3,gy-s.y);

    const factor=clamp(s.wind/170,0.2,2);

    const top=profile[0]*factor;
    const bottom=profile[1]*factor;

    s.radius=Math.max(4,bottom);
    s.width=Math.round(bottom*2*C.scale);
    s.shape=shape;

    const count=Math.min(
        180,Math.floor(C.spawnRate*0.5)
    );

    for(let j=0;j<count;j++){
        const t=Math.random();
        const yy=s.y+t*length;

        const r=top+(bottom-top)*t;

        const bend=Math.sin(
            t*3+s.age*0.025
        )*r*0.14;

        const xx=s.x+bend+rand(-r,r);

        particle("wx7_funnel",xx,yy,25);
    }

    if(s.wind>140){
        for(let j=0;j<20;j++){
            particle(
                "wx7_debris",
                s.x+rand(-bottom*1.4,bottom*1.4),
                gy-rand(0,8),45
            );
        }
    }

    if(shape==="multi_vortex" ||
       (shape==="wedge" && s.wind>190)){

        for(let k=0;k<5;k++){
            const a=s.age*0.13+k*TAU/5;

            const vx=s.x+
                Math.cos(a)*bottom*0.8;

            for(let j=0;j<10;j++){
                particle(
                    "wx7_vortex",
                    vx+rand(-3,3),
                    gy-rand(0,length*0.7),18
                );
            }
        }
    }

    for(let j=0;j<50;j++){
        const xx=Math.round(
            s.x+rand(-bottom*2,bottom*2)
        );

        const yy=Math.round(
            gy-rand(0,Math.max(8,length))
        );

        const p=at(xx,yy);

        if(p){
            const distance=Math.abs(xx-s.x);
            const wind=s.wind*
                clamp(1-distance/(bottom*2.5),0,1);

            damagePixel(p,wind);
        }
    }

    award("Observe tornado",100);
}

// ==========================================
// SUPERCELL ENGINE
// ==========================================

function stormInit(p,type,max,shape){
    if(p.wxType) return;

    p.wxType=type;
    p.age=0;
    p.wind=0;
    p.maxWind=max;
    p.fixedShape=shape||null;
    p.radius=15;
    p.width=0;
    p.stage="Developing";
    p.wxPressure=C.pressure;
    p.peakWind=0;
    p.split=false;
    p.direction=1;
    p.history=[];

    W.storms.add(p);
}

function recordStorm(p){
    if(p.age%100!==0) return;

    const sample={
        age:p.age,
        x:p.x,y:p.y,
        wind:Math.round(p.wind),
        pressure:Math.round(p.wxPressure),
        width:p.width||0,
        stage:p.stage
    };

    p.history.push(sample);

    if(p.history.length>300)
        p.history.shift();

    W.history.push(sample);

    if(W.history.length>5000)
        W.history.shift();
}

function stormCloud(p){
    for(let j=0;j<35;j++){
        particle(
            "wx7_cloud",
            p.x+rand(-65,85),
            p.y-rand(2,30),65
        );
    }

    for(let j=0;j<15;j++){
        particle(
            "wx7_rainband",
            p.x+rand(10,65),
            p.y+rand(1,45),60
        );
    }

    if(C.cape>1800 && Math.random()<0.4){
        particle(
            "wx7_hail",
            p.x+rand(10,35),
            p.y+rand(2,15),70
        );
    }

    if(Math.random()<0.025){
        for(let j=0;j<25;j++){
            particle(
                "wx7_lightning",
                p.x+Math.sin(j*0.7)*3,
                p.y+j,5
            );
        }
    }
}

function supercellTick(p,max,shape){
    stormInit(p,"supercell",max,shape);

    p.age++;

    if(p.age>9000){
        award("Complete storm life cycle",250);
        W.storms.delete(p);
        remove(p);
        return;
    }

    if(p.age%5!==0) return;

    const i=gridLocation(p.x,p.y);
    const stp=potential();

    const energy=clamp(
        C.cape/4000+
        G.a.q[i]*0.4+
        G.a.w[i]*0.01,
        0,2
    );

    const cycle=Math.max(0,p.age-400)%2000;
    let target=0;

    if(p.age<250){
        p.stage="Developing updraft";
    }else if(p.age<400){
        p.stage="Mesocyclone";
    }else if(cycle<250){
        p.stage="Wall cloud";
        target=25;
    }else if(cycle<500){
        p.stage="Tornadogenesis";
        target=p.maxWind*0.45;
    }else if(cycle<1400){
        p.stage="Mature tornado";
        target=Math.min(
            p.maxWind,C.maxWind,
            55+stp*28+energy*75
        );
    }else if(cycle<1700){
        p.stage="RFD occlusion";
        target=p.maxWind*0.3;
    }else{
        p.stage="Rope-out";
        target=0;
    }

    if(stp<0.4 && !shape) target=0;
    if(p.age>8000) target=0;

    p.wind+=(target-p.wind)*0.055;

    p.peakWind=Math.max(
        p.peakWind,p.wind
    );

    p.wxPressure=C.pressure-
        Math.min(150,p.wind*p.wind*0.0005);

    G.a.w[i]=clamp(G.a.w[i]+0.2,0,80);
    G.a.p[i]=Math.max(850,G.a.p[i]-0.02);

    stormCloud(p);
    drawFunnel(p);

    if(p.age>800 &&
       !p.split &&
       C.shear>50 &&
       Math.random()<0.006 &&
       W.storms.size<C.maxStorms){

        const child=put(
            "wx7_supercell",
            p.x-25,p.y+5
        );

        if(child){
            stormInit(
                child,"supercell",max,null
            );

            child.direction=-1;
            p.split=true;
            award("Supercell splitting",200);
        }
    }

    if(p.age%70===0){
        tryMove(
            p,p.x+p.direction,p.y
        );
    }

    recordStorm(p);
}

function registerStorm(id,name,tick,color){
    elements[id]={
        name,
        color:color||["#4a535b","#737c83"],
        category:"weather",
        behavior:behaviors.WALL,
        state:"gas",
        density:1,
        excludeRandom:true,
        tick
    };
}

registerStorm(
    "wx7_supercell",
    "V7 Dynamic Supercell",
    p=>supercellTick(p,C.maxWind,null)
);

const efWinds=[75,98,123,150,185,500];

for(let e=0;e<6;e++){
    for(const shape of Object.keys(shapes)){
        registerStorm(
            "wx7_ef"+e+"_"+shape,
            "V7 EF"+e+" "+shape,
            p=>supercellTick(
                p,efWinds[e],shape
            )
        );
    }
}

registerStorm(
    "wx7_landspout","V7 Landspout",
    p=>supercellTick(p,100,"rope")
);

registerStorm(
    "wx7_waterspout","V7 Waterspout",
    p=>supercellTick(p,95,"cone")
);

registerStorm(
    "wx7_gustnado","V7 Gustnado",
    p=>supercellTick(p,80,"drill_bit")
);

registerStorm(
    "wx7_dust_devil","V7 Dust Devil",
    p=>supercellTick(p,55,"rope"),
    "#b89a73"
);

registerStorm(
    "wx7_fire_whirl","V7 Fire Whirl",
    p=>{
        supercellTick(p,100,"rope");
        if(Math.random()<0.3)
            put("fire",p.x+1,p.y+1);
    },
    "#ff8833"
);

// ==========================================
// TROPICAL CYCLONES
// ==========================================

function cycloneTick(p,max){
    stormInit(p,"cyclone",max,null);
    p.age++;

    if(p.age>12000){
        W.storms.delete(p);
        remove(p);
        return;
    }

    if(p.age%6!==0) return;

    const i=gridLocation(p.x,p.y);
    const k=i%(G.n*G.n);

    const favorable=
        C.sst>=26.5 &&
        C.shear<30 &&
        humidity()>55 &&
        Math.abs(C.latitude)>3;

    let target=favorable?max:30;

    if(!G.ocean[k]) target*=0.65;

    if(p.wind>115 && p.age%2400>1800){
        target*=0.75;
        p.stage="Eyewall replacement";
    }else{
        p.stage=category(p.wind);
    }

    p.wind+=(target-p.wind)*0.025;

    p.radius=clamp(12+p.wind*0.35,15,85);

    p.width=p.radius*2*C.scale;

    p.wxPressure=C.pressure-
        Math.min(150,p.wind*0.65);

    G.sst[k]=Math.max(
        18,G.sst[k]-p.wind*0.00003
    );

    for(let j=0;j<100;j++){
        const r=rand(
            p.radius*0.25,p.radius*2
        );

        const a=p.age*0.018+
            r*0.09+
            pick([0,TAU/3,TAU*2/3]);

        particle(
            "wx7_cloud",
            p.x+Math.cos(a)*r,
            p.y+Math.sin(a)*r,50
        );
    }

    for(let j=0;j<40;j++){
        const a=rand(0,TAU);
        const r=p.radius*0.35;

        particle(
            "wx7_eyewall",
            p.x+Math.cos(a)*r,
            p.y+Math.sin(a)*r,35
        );
    }

    for(let j=0;j<30;j++){
        const x=Math.round(
            p.x+rand(-p.radius,p.radius)
        );

        const y=Math.round(
            p.y+rand(-p.radius,p.radius)
        );

        const q=at(x,y);

        if(q){
            damagePixel(
                q,vortexWind(p,x,y).speed
            );
        }
    }

    if(p.wind>100 &&
       G.ocean[k] &&
       Math.random()<0.25){

        const x=Math.round(
            p.x+rand(-25,25)
        );

        put("water",x,ground(x,p.y));
    }

    if(p.age%100===0)
        tryMove(p,p.x-1,p.y);

    recordStorm(p);
    award("Observe tropical cyclone",150);
}

const cyclones={
    depression:35,
    tropical_storm:65,
    cat1:90,
    cat2:105,
    cat3:125,
    cat4:150,
    cat5:190,
    super_typhoon:215
};

for(const [name,max] of Object.entries(cyclones)){
    registerStorm(
        "wx7_"+name,
        "V7 "+name.replaceAll("_"," "),
        p=>cycloneTick(p,max),
        ["#cccccc","#eeeeee","#9ba6af"]
    );
}

// ==========================================
// OTHER WEATHER HAZARDS
// ==========================================

const hazards={
    derecho:[125,"rainband"],
    microburst:[110,"rainband"],
    downburst:[95,"rainband"],
    squall_line:[100,"rainband"],
    multicell:[80,"cloud"],
    blizzard:[70,"snow"],
    snowstorm:[40,"snow"],
    freezing_rain:[30,"hail"],
    monsoon:[55,"rainband"],
    flash_flood:[25,"water"],
    storm_surge:[60,"water"],
    dust_storm:[80,"dust"],
    heatwave:[10,"heat"],
    drought:[10,"heat"],
    extratropical_cyclone:[100,"cloud"]
};

for(const [name,settings] of Object.entries(hazards)){
    registerStorm(
        "wx7_"+name,
        "V7 "+name.replaceAll("_"," "),
        p=>{
            stormInit(
                p,"hazard",settings[0],null
            );

            p.age++;

            if(p.age>3000){
                W.storms.delete(p);
                remove(p);
                return;
            }

            if(p.age%8!==0) return;

            p.wind=settings[0]*
                Math.sin(Math.PI*p.age/3000);

            p.radius=35;
            p.stage=name;
            p.wxPressure=C.pressure-p.wind*0.2;

            for(let j=0;j<30;j++){
                const x=Math.round(
                    p.x+rand(-40,40)
                );

                const y=Math.round(
                    p.y+rand(-10,30)
                );

                if(settings[1]==="water"){
                    put("water",x,y);
                }else if(settings[1]==="heat"){
                    const q=at(x,y);
                    if(q) q.temp+=0.5;
                }else{
                    particle(
                        "wx7_"+settings[1],
                        x,y,60
                    );
                }

                const q=at(x,y);
                if(q) damagePixel(q,p.wind);
            }

            recordStorm(p);
        }
    );
}

// ==========================================
// ATMOSPHERIC FRONTS
// ==========================================

const fronts={
    cold_front:[-5,0.12],
    warm_front:[5,0.08],
    dryline:[3,-0.25],
    stationary_front:[0,0.15],
    occluded_front:[-2,0.10]
};

for(const [name,values] of Object.entries(fronts)){
    registerStorm(
        "wx7_"+name,
        "V7 "+name.replaceAll("_"," "),
        p=>{
            p.age=(p.age||0)+1;

            if(p.age%20===0){
                const i=gridLocation(p.x,p.y);

                G.a.t[i]+=values[0]*0.05;
                G.a.q[i]=clamp(
                    G.a.q[i]+values[1]*0.1,
                    0,1.5
                );

                G.a.w[i]+=0.5;

                for(let j=0;j<15;j++){
                    particle(
                        "wx7_cloud",
                        p.x+rand(-20,20),
                        p.y+rand(-3,3),60
                    );
                }

                if(C.cape>1200 &&
                   C.cin<100 &&
                   W.storms.size<C.maxStorms &&
                   Math.random()<0.02){

                    put(
                        "wx7_supercell",
                        p.x,p.y-5
                    );
                }
            }

            if(p.age>2500) remove(p);
        }
    );
}

// ==========================================
// TERRAIN TOOLS
// ==========================================

const terrainTools={
    mountain:2500,
    hill:600,
    plains:50,
    ocean:0,
    desert:100,
    forest:200,
    low_pressure:-1,
    high_pressure:-2,
    moisture:-3
};

for(const [name,value] of Object.entries(terrainTools)){
    registerStorm(
        "wx7_terrain_"+name,
        "V7 Terrain "+name,
        p=>{
            const i=gridLocation(p.x,p.y);
            const k=i%(G.n*G.n);

            if(value===-1) G.a.p[i]-=15;
            else if(value===-2) G.a.p[i]+=15;
            else if(value===-3) G.a.q[i]=1;
            else{
                G.terrain[k]=value;
                G.ocean[k]=name==="ocean"?1:0;

                if(name==="desert")
                    G.a.q[i]=0.15;

                if(name==="forest")
                    G.a.q[i]=0.85;
            }

            remove(p);
        },
        "#64865b"
    );
}

// ==========================================
// DESTRUCTIBLE CITY MATERIALS
// ==========================================

const buildings={
    road:"#444444",
    house:"#b98b64",
    barn:"#9d382d",
    skyscraper:"#81939d",
    bridge:"#777777",
    powerline:"#363636",
    shelter:"#687b72",
    station:"#ddd5b8",
    siren:"#d6b93c"
};

for(const [name,color] of Object.entries(buildings)){
    elements["wx7_"+name]={
        name:"V7 "+name,
        color,
        category:"weather",
        behavior:behaviors.WALL,
        state:"solid",
        density:2000,
        hardness:0.7,
        excludeRandom:true
    };
}

registerStorm(
    "wx7_city_builder",
    "V7 Build Research Town",
    p=>{
        const x=p.x,y=p.y;

        remove(p);

        for(let dx=-55;dx<=55;dx++){
            put("wx7_road",x+dx,y);
        }

        for(let b=-4;b<=4;b++){
            const bx=x+b*12;
            const h=b%3===0?16:7;

            for(let dx=-4;dx<=4;dx++){
                for(let dy=1;dy<=h;dy++){
                    if(dx===-4 || dx===4 ||
                       dy===1 || dy===h){

                        put(
                            h>10
                            ?"wx7_skyscraper"
                            :"wx7_house",
                            bx+dx,y-dy
                        );
                    }
                }
            }
        }

        put("wx7_siren",x,y-20);
        put("wx7_station",x+50,y-1);
    },
    "#b6c7a1"
);

// ==========================================
// STORM CHASING VEHICLES
// ==========================================

const vehicleTypes={
    scti_interceptor:{
        color:"#2d79bd",
        armor:240,
        team:"SCTI"
    },
    mft_interceptor:{
        color:"#db7434",
        armor:240,
        team:"MFT"
    },
    tiv:{
        color:"#888888",
        armor:280,
        team:"Research"
    },
    dominator:{
        color:"#b0b0b0",
        armor:260,
        team:"Research"
    },
    dow:{
        color:"#eeeeee",
        armor:130,
        team:"Radar"
    },
    scout:{
        color:"#557755",
        armor:100,
        team:"Research"
    }
};

function vehicleTick(p,type){
    if(!p.wxVehicle){
        p.wxVehicle=true;
        p.vehicleType=type;
        p.team=vehicleTypes[type].team;
        p.armor=vehicleTypes[type].armor;
        p.health=100;
        p.fuel=100;
        p.speed=0;
        p.anchor=false;
        p.headlights=false;

        W.vehicles.add(p);

        if(!W.selectedVehicle)
            W.selectedVehicle=p;
    }

    const env=environment(p.x,p.y);
    p.localWind=env.wind;

    const protection=p.armor*
        (p.anchor?1.5:1);

    if(env.wind>protection){
        p.health-=(
            env.wind-protection
        )*0.0008;
    }

    if(p.health<=0){
        W.vehicles.delete(p);

        if(W.selectedVehicle===p)
            W.selectedVehicle=null;

        if(elements.metal)
            changePixel(p,"metal");

        return;
    }

    if(W.selectedVehicle===p &&
       !p.anchor && p.fuel>0){

        let dx=0,dy=0;

        if(W.keys.a) dx=-1;
        if(W.keys.d) dx=1;
        if(W.keys.w) dy=-1;
        if(W.keys.s) dy=1;

        if(dx||dy){
            p.speed=35;

            if(tryMove(p,p.x+dx,p.y+dy)){
                p.fuel=Math.max(0,p.fuel-0.025);
            }
        }else{
            p.speed=0;
        }
    }

    if(!p.anchor &&
       env.wind>p.armor &&
       Math.random()<0.1){

        tryMove(
            p,
            p.x+Math.sign(env.u),
            p.y+Math.sign(env.v)
        );
    }

    if(p.headlights && Math.random()<0.3){
        particle(
            "wx7_lightning",
            p.x+2,p.y,3
        );
    }
}

for(const [name,data] of Object.entries(vehicleTypes)){
    elements["wx7_"+name]={
        name:"V7 "+name.replaceAll("_"," "),
        color:data.color,
        category:"weather",
        behavior:behaviors.WALL,
        state:"solid",
        density:4000,
        excludeRandom:true,
        tick:p=>vehicleTick(p,name)
    };
}

function selected(){
    if(alive(W.selectedVehicle))
        return W.selectedVehicle;

    W.selectedVehicle=
        [...W.vehicles].find(alive)||null;

    return W.selectedVehicle;
}

function deployProbe(){
    const p=selected();
    if(!p) return;

    for(const dx of [1,-1,2,-2]){
        const probe=put(
            "wx7_probe",p.x+dx,p.y
        );

        if(probe){
            probe.team=p.team;
            return;
        }
    }
}

elements.wx7_probe={
    name:"V7 Research Probe",
    color:["#ffb52e","#d98a00"],
    category:"weather",
    behavior:behaviors.WALL,
    state:"solid",
    density:5000,
    excludeRandom:true,

    tick(p){
        if(!p.samples){
            p.samples=[];
            p.peakWind=0;
            p.minPressure=1100;
            p.age=0;
            W.probes.add(p);
        }

        p.age++;

        if(p.age%10!==0) return;

        const e=environment(p.x,p.y);

        p.samples.push({
            time:p.age,
            wind:e.wind,
            pressure:e.pressure,
            temperature:e.temperature,
            humidity:e.humidity
        });

        p.peakWind=Math.max(
            p.peakWind,e.wind
        );

        p.minPressure=Math.min(
            p.minPressure,e.pressure
        );

        if(p.samples.length>1000)
            p.samples.shift();

        if(e.wind>65)
            award("Probe recorded tornado winds",300);

        if(e.wind>150)
            award("Extreme probe measurement",500);
    }
};

document.addEventListener("keydown",e=>{
    if(["INPUT","SELECT","TEXTAREA"].includes(
        e.target.tagName
    )) return;

    const k=e.key.toLowerCase();

    if(!selected()) return;

    if(["w","a","s","d","p","g","h","v"].includes(k)){
        W.keys[k]=true;
        e.preventDefault();
    }

    if(e.repeat) return;

    const p=selected();

    if(k==="p") deployProbe();
    if(k==="g") p.anchor=!p.anchor;
    if(k==="h") p.headlights=!p.headlights;

    if(k==="v"){
        const list=[...W.vehicles].filter(alive);
        const i=list.indexOf(p);

        W.selectedVehicle=
            list[(i+1)%list.length];
    }
},true);

document.addEventListener("keyup",e=>{
    W.keys[e.key.toLowerCase()]=false;
});

window.addEventListener("blur",()=>{
    W.keys={};
});

// ==========================================
// HISTORICAL-INSPIRED SCENARIOS
// ==========================================

const scenarios={
    tri_state_1925:[250,"wedge"],
    xenia_1974:[240,"cone"],
    jarrell_1997:[260,"wedge"],
    bridge_creek_1999:[300,"wedge"],
    joplin_2011:[230,"multi_vortex"],
    el_reno_2011:[280,"wedge"],
    moore_2013:[230,"wedge"],
    el_reno_2013:[295,"multi_vortex"]
};

for(const [name,data] of Object.entries(scenarios)){
    registerStorm(
        "wx7_"+name,
        "V7 Scenario "+name.replaceAll("_"," "),
        p=>supercellTick(p,data[0],data[1]),
        ["#383838","#555555"]
    );
}

registerStorm(
    "wx7_haiyan_2013",
    "V7 Haiyan-inspired scenario",
    p=>cycloneTick(p,195)
);

registerStorm(
    "wx7_patricia_2015",
    "V7 Patricia-inspired scenario",
    p=>cycloneTick(p,215)
);

registerStorm(
    "wx7_outbreak",
    "V7 Tornado Outbreak",
    p=>{
        const x=p.x,y=p.y;
        remove(p);

        for(let j=0;j<6;j++){
            if(W.storms.size>=C.maxStorms) break;

            put(
                "wx7_ef"+
                pick([2,3,4,5])+"_"+
                pick(Object.keys(shapes)),
                x+(j-3)*25,
                y+Math.round(rand(-8,8))
            );
        }
    }
);

// ==========================================
// AUTOMATIC WEATHER GENERATION
// ==========================================

function automaticWeather(){
    if(!C.automatic ||
       W.storms.size>=C.maxStorms)
        return;

    const d=dimensions();

    for(let j=0;j<8;j++){
        const x=Math.floor(rand(0,d.w));
        const y=Math.floor(rand(2,d.h*0.35));

        const i=gridLocation(x,y);

        if(G.a.q[i]>0.55 &&
           C.cape>1800 &&
           C.cin<100 &&
           Math.random()<0.015){

            put("wx7_supercell",x,y);
            break;
        }

        if(C.sst>28 &&
           C.shear<20 &&
           G.ocean[i%(G.n*G.n)] &&
           Math.random()<0.008){

            put("wx7_cat3",x,y);
            break;
        }
    }
}

// ==========================================
// RADAR & SATELLITE ENGINE
// ==========================================

const radarModes=[
    "Reflectivity",
    "Base Velocity",
    "Storm Relative Velocity",
    "Correlation Coefficient",
    "Differential Reflectivity",
    "Spectrum Width",
    "Infrared Satellite",
    "Visible Satellite",
    "Pressure",
    "Temperature",
    "Moisture",
    "Vorticity",
    "Jet Stream",
    "Ocean Temperature",
    "Ocean Currents",
    "Terrain",
    "Damage Track"
];

let radarMode="Reflectivity";
let radarLayer=0;
let radarCanvas=null;

function rgb(r,g,b){
    return [
        clamp(r,0,255),
        clamp(g,0,255),
        clamp(b,0,255)
    ];
}

function radarColor(i,k){
    const a=G.a;

    switch(radarMode){

    case "Reflectivity":{
        const r=a.rain[i];

        if(r>0.8) return [230,0,220];
        if(r>0.6) return [255,30,30];
        if(r>0.4) return [255,210,0];
        if(r>0.2) return [0,190,50];

        return rgb(5,r*500,25+r*300);
    }

    case "Base Velocity":
    case "Storm Relative Velocity":{
        const u=a.u[i]-
            (radarMode==="Storm Relative Velocity"
            ?10:0);

        return u>=0
            ?rgb(20+u*6,10,20)
            :rgb(10,20-u*6,20);
    }

    case "Correlation Coefficient":
        return rgb(
            200-a.z[i]*20,
            80+a.q[i]*150,
            80+a.cloud[i]*100
        );

    case "Differential Reflectivity":
        return rgb(
            a.rain[i]*250,
            a.q[i]*120,
            50
        );

    case "Spectrum Width":
        return rgb(
            Math.abs(a.z[i])*35,
            Math.abs(a.z[i])*15,
            100
        );

    case "Infrared Satellite":{
        const t=clamp(
            (40-a.t[i])*3,0,255
        );

        return rgb(t,t*0.8,255-t*0.5);
    }

    case "Visible Satellite":{
        const c=30+a.cloud[i]*225;
        return rgb(c,c,c);
    }

    case "Pressure":{
        const p=(a.p[i]-850)*1.2;
        return rgb(p,100,255-p);
    }

    case "Temperature":{
        const t=(a.t[i]+40)*3;
        return rgb(t,60,255-t);
    }

    case "Moisture":
        return rgb(
            30,50+a.q[i]*200,
            a.q[i]*160
        );

    case "Vorticity":
        return rgb(
            100+a.z[i]*30,
            20,
            100-a.z[i]*30
        );

    case "Jet Stream":
        return rgb(
            Math.abs(a.u[i])*4,
            Math.abs(a.u[i])*2,
            60
        );

    case "Ocean Temperature":
        return G.ocean[k]
            ?rgb(G.sst[k]*7,80,255-G.sst[k]*5)
            :[65,80,45];

    case "Ocean Currents":
        return rgb(
            80+G.cu[k]*80,
            80+G.cv[k]*80,
            150
        );

    case "Terrain":
        return G.ocean[k]
            ?[25,75,145]
            :rgb(
                60+G.terrain[k]*0.06,
                120+G.terrain[k]*0.03,
                50
            );

    default:
        return [25,30,35];
    }
}

function renderRadar(){
    if(!radarCanvas) return;

    const ctx=radarCanvas.getContext("2d");
    const n=G.n;

    radarCanvas.width=n;
    radarCanvas.height=n;

    const img=ctx.createImageData(n,n);

    for(let k=0;k<n*n;k++){
        const i=radarLayer*n*n+k;
        const c=radarColor(i,k);

        img.data[k*4]=c[0];
        img.data[k*4+1]=c[1];
        img.data[k*4+2]=c[2];
        img.data[k*4+3]=255;
    }

    ctx.putImageData(img,0,0);

    const d=dimensions();

    if(radarMode==="Damage Track"){
        ctx.fillStyle="#ff55bb";

        for(const hit of W.damage){
            ctx.fillRect(
                hit.x/d.w*n,
                hit.y/d.h*n,1,1
            );
        }
    }

    for(const s of W.storms){
        if(!alive(s)) continue;

        const x=s.x/d.w*n;
        const y=s.y/d.h*n;
        const r=clamp(
            s.radius/d.w*n,2,n/3
        );

        if(radarMode==="Reflectivity"){
            ctx.strokeStyle="#ffff00";
            ctx.lineWidth=2;
            ctx.beginPath();

            ctx.arc(
                x,y,r,0.4,Math.PI*1.8
            );

            ctx.stroke();

            ctx.strokeStyle="#ff3333";
            ctx.beginPath();
            ctx.arc(x,y,r*0.6,0,TAU);
            ctx.stroke();

        }else if(radarMode.includes("Velocity")){
            ctx.fillStyle="#ff2222";
            ctx.beginPath();
            ctx.arc(x-r*0.35,y,r*0.4,0,TAU);
            ctx.fill();

            ctx.fillStyle="#22ff44";
            ctx.beginPath();
            ctx.arc(x+r*0.35,y,r*0.4,0,TAU);
            ctx.fill();

        }else if(
            radarMode==="Correlation Coefficient"
        ){
            if(s.wind>100){
                ctx.fillStyle="#b342ff";
                ctx.fillRect(x-2,y-2,4,4);
            }
        }

        ctx.strokeStyle="#ffffff";
        ctx.strokeRect(x-1,y-1,2,2);
    }

    for(const v of W.vehicles){
        if(!alive(v)) continue;

        ctx.fillStyle=v===selected()
            ?"#ffff00":"#ffffff";

        ctx.fillRect(
            v.x/d.w*n-1,
            v.y/d.h*n-1,3,3
        );
    }

    for(const p of W.probes){
        if(!alive(p)) continue;

        ctx.fillStyle="#ff9900";
        ctx.fillRect(
            p.x/d.w*n,p.y/d.h*n,2,2
        );
    }
}

// ==========================================
// RESEARCH QUIZZES
// ==========================================

const quiz=[
    {
        q:"What does CAPE measure?",
        a:["Atmospheric buoyant energy",
           "Tornado width","Ocean salinity"],
        correct:0
    },
    {
        q:"What determines a real EF rating?",
        a:["Funnel color","Damage indicators",
           "Tornado duration"],
        correct:1
    },
    {
        q:"What is a mesocyclone?",
        a:["Rotating thunderstorm updraft",
           "Hurricane eye","Snow band"],
        correct:0
    },
    {
        q:"What can a radar velocity couplet indicate?",
        a:["Rotation","Sunlight","Air temperature"],
        correct:0
    },
    {
        q:"What generally fuels tropical cyclones?",
        a:["Cold mountains","Warm ocean water",
           "Dry desert air"],
        correct:1
    },
    {
        q:"Does a wedge shape guarantee EF5 damage?",
        a:["Yes","No"],correct:1
    },
    {
        q:"What does LCL describe?",
        a:["Approximate condensation level",
           "Maximum hurricane wind",
           "Tornado path length"],
        correct:0
    }
];

function runQuiz(){
    const q=pick(quiz);

    const answer=prompt(
        q.q+"\n\n"+
        q.a.map(
            (a,i)=>(i+1)+". "+a
        ).join("\n")
    );

    if(answer===null) return;

    if(Number(answer)-1===q.correct){
        award(q.q,50);
        alert("Correct! Research points awarded.");
    }else{
        alert(
            "Correct answer: "+
            q.a[q.correct]
        );
    }
}

// ==========================================
// RESEARCH DASHBOARD
// ==========================================

function createDashboard(){
    const panel=document.createElement("div");

    panel.id="wx7-dashboard";

    panel.style.cssText=`
        position:fixed;
        top:10px;
        right:10px;
        width:320px;
        max-height:85vh;
        overflow:auto;
        z-index:99999;
        background:#101923;
        color:#e5f4ff;
        border:1px solid #4b708e;
        border-radius:10px;
        padding:10px;
        font:12px monospace;
        box-shadow:0 4px 18px #0008;
    `;

    const title=document.createElement("div");

    title.textContent=
        "WX7 | SCTI & MFT RESEARCH";

    title.style.cssText=
        "font-size:15px;font-weight:bold;"+
        "color:#80d8ff;margin-bottom:8px;";

    panel.appendChild(title);

    const body=document.createElement("div");

    function button(text,fn,parent=body){
        const b=document.createElement("button");
        b.textContent=text;

        b.style.cssText=
            "background:#263d50;color:white;"+
            "border:1px solid #50728b;"+
            "padding:5px;margin:2px;"+
            "border-radius:4px;cursor:pointer;";

        b.onclick=fn;
        parent.appendChild(b);
        return b;
    }

    button("Minimize / Open",()=>{
        body.style.display=
            body.style.display==="none"
            ?"block":"none";
    },panel);

    panel.appendChild(body);

    const stats=document.createElement("pre");

    stats.style.cssText=
        "white-space:pre-wrap;line-height:1.5;";

    body.appendChild(stats);

    const select=document.createElement("select");

    for(const mode of radarModes){
        const o=document.createElement("option");
        o.value=mode;
        o.textContent=mode;
        select.appendChild(o);
    }

    select.onchange=()=>{
        radarMode=select.value;
        renderRadar();
    };

    body.appendChild(select);

    radarCanvas=document.createElement("canvas");

    radarCanvas.style.cssText=
        "width:100%;aspect-ratio:1;"+
        "image-rendering:pixelated;"+
        "background:#000;margin:6px 0;";

    body.appendChild(radarCanvas);

    function slider(label,key,min,max,step){
        const row=document.createElement("div");

        const caption=document.createElement("div");

        caption.textContent=label+": "+C[key];

        const input=document.createElement("input");

        input.type="range";
        input.min=min;
        input.max=max;
        input.step=step;
        input.value=C[key];
        input.style.width="100%";

        input.oninput=()=>{
            C[key]=Number(input.value);
            caption.textContent=
                label+": "+C[key];
        };

        row.append(caption,input);
        body.appendChild(row);
    }

    const layerInput=document.createElement("input");

    layerInput.type="range";
    layerInput.min=0;
    layerInput.max=C.layers-1;
    layerInput.value=0;
    layerInput.style.width="100%";

    const layerLabel=document.createElement("div");
    layerLabel.textContent="Radar altitude: 0 m";

    layerInput.oninput=()=>{
        radarLayer=Number(layerInput.value);
        layerLabel.textContent=
            "Radar altitude: "+
            radarLayer*1500+" m";
    };

    body.append(layerLabel,layerInput);

    const quality=document.createElement("select");

    for(const n of [32,64,128,256]){
        const o=document.createElement("option");
        o.value=n;
        o.textContent=n+" × "+n+" grid";
        quality.appendChild(o);
    }

    quality.value=C.resolution;

    quality.onchange=()=>{
        C.resolution=Number(quality.value);
        initializeGrid();
    };

    body.appendChild(quality);

    slider("Particle budget","particleBudget",
        500,100000,500);

    slider("Spawn rate per tick","spawnRate",
        10,2000,10);

    slider("Maximum wind mph","maxWind",
        100,500,10);

    slider("Temperature C","temperature",
        -20,50,1);

    slider("Dewpoint C","dewpoint",
        -30,35,1);

    slider("CAPE J/kg","cape",
        0,8000,100);

    slider("CIN J/kg","cin",
        0,300,5);

    slider("Shear kt","shear",
        0,120,5);

    slider("SRH","srh",
        0,800,25);

    slider("Sea temperature C","sst",
        0,38,0.5);

    slider("Pressure hPa","pressure",
        850,1050,1);

    slider("Latitude","latitude",
        -90,90,1);

    slider("Season","season",
        0,365,1);

    slider("Time of day","hour",
        0,23,1);

    slider("ENSO","enso",
        -3,3,0.1);

    slider("Maximum storms","maxStorms",
        1,30,1);

    function checkbox(label,key){
        const wrap=document.createElement("label");
        wrap.style.display="block";

        const input=document.createElement("input");
        input.type="checkbox";
        input.checked=C[key];

        input.onchange=()=>{
            C[key]=input.checked;
        };

        wrap.append(
            input,
            document.createTextNode(label)
        );

        body.appendChild(wrap);
    }

    checkbox("Automatic lag protection","adaptive");
    checkbox("Automatic weather","automatic");
    checkbox("Destruction","destruction");

    button("Outbreak environment",()=>{
        Object.assign(C,{
            temperature:33,
            dewpoint:25,
            cape:5500,
            cin:10,
            shear:75,
            srh:450,
            latitude:35
        });

        initializeGrid();
    });

    button("Tropical environment",()=>{
        Object.assign(C,{
            temperature:30,
            dewpoint:27,
            cape:2200,
            cin:10,
            shear:10,
            sst:31,
            latitude:15
        });

        initializeGrid();
    });

    button("Winter environment",()=>{
        Object.assign(C,{
            temperature:-8,
            dewpoint:-10,
            cape:100,
            shear:30,
            season:355
        });

        initializeGrid();
    });

    button("Stable atmosphere",()=>{
        Object.assign(C,{
            cape:50,cin:250,
            shear:5,srh:10
        });

        initializeGrid();
    });

    button("Pause atmosphere",()=>{
        C.running=!C.running;
    });

    button("Clear weather particles",()=>{
        for(const p of W.particles)
            remove(p);

        W.particles.clear();
    });

    button("Emergency stop",()=>{
        C.automatic=false;
        C.running=false;

        for(const p of W.storms)
            remove(p);

        for(const p of W.particles)
            remove(p);

        W.storms.clear();
        W.particles.clear();
    });

    button("Deploy probe",deployProbe);

    button("Toggle anchors",()=>{
        const p=selected();
        if(p) p.anchor=!p.anchor;
    });

    button("Refuel / Repair",()=>{
        const p=selected();

        if(p){
            p.fuel=100;
            p.health=100;
        }
    });

    button("Meteorology quiz",runQuiz);

    button("Research log",()=>{
        const probes=[...W.probes]
            .filter(alive)
            .map(p=>
                "Team: "+(p.team||"Research")+
                "\nPeak wind: "+
                p.peakWind.toFixed(1)+" mph"+
                "\nMinimum pressure: "+
                p.minPressure.toFixed(1)+" hPa"+
                "\nSamples: "+p.samples.length
            );

        alert(
            "SCTI & MFT RESEARCH LOG\n\n"+
            "Score: "+W.score+"\n"+
            [...W.missions].join("\n")+
            "\n\n"+probes.join("\n\n")
        );
    });

    button("Copy research data",()=>{
        const data={
            storms:W.history,
            damage:W.damage,
            probes:[...W.probes].map(p=>({
                team:p.team,
                samples:p.samples
            })),
            missions:[...W.missions],
            score:W.score
        };

        if(navigator.clipboard){
            navigator.clipboard.writeText(
                JSON.stringify(data,null,2)
            ).then(()=>{
                alert("Research data copied.");
            }).catch(()=>{
                alert("Clipboard access unavailable.");
            });
        }
    });

    const sounding=document.createElement("canvas");

    sounding.width=280;
    sounding.height=160;
    sounding.style.width="100%";

    body.appendChild(sounding);

    function renderSounding(){
        const ctx=sounding.getContext("2d");

        ctx.fillStyle="#0b131c";
        ctx.fillRect(0,0,280,160);

        ctx.font="10px monospace";
        ctx.fillStyle="#ffffff";
        ctx.fillText("Synthetic sounding",8,12);

        for(let l=0;l<C.layers;l++){
            const y=145-l*18;

            ctx.strokeStyle="#344453";
            ctx.beginPath();
            ctx.moveTo(35,y);
            ctx.lineTo(270,y);
            ctx.stroke();

            ctx.fillStyle="#aabbcc";
            ctx.fillText(l*1.5+"km",2,y);
        }

        for(const [color,base,lapse] of [
            ["#ff5555",C.temperature,9.75],
            ["#55ff88",C.dewpoint,7.5],
            ["#ffcc44",C.temperature,7]
        ]){
            ctx.strokeStyle=color;
            ctx.beginPath();

            for(let l=0;l<C.layers;l++){
                const x=140+(base-l*lapse)*2+
                    l*5;

                const y=145-l*18;

                if(l===0) ctx.moveTo(x,y);
                else ctx.lineTo(x,y);
            }

            ctx.stroke();
        }
    }

    document.body.appendChild(panel);

    setInterval(()=>{
        const storms=[...W.storms].filter(alive);

        const strongest=storms.sort(
            (a,b)=>(b.wind||0)-(a.wind||0)
        )[0];

        const v=selected();

        stats.textContent=
            "FPS: "+W.fps.toFixed(0)+"\n"+
            "Particles: "+W.particles.size+
            " / "+W.effectiveBudget+"\n"+
            "Maximum budget: "+
            C.particleBudget+"\n"+
            "Storms: "+storms.length+"\n"+
            "Research score: "+W.score+"\n"+
            "RH: "+humidity().toFixed(0)+"%\n"+
            "LCL: "+lcl().toFixed(0)+" m\n"+
            "Ideal updraft: "+
            Math.sqrt(2*C.cape).toFixed(1)+
            " m/s\n"+
            "Rotation index: "+
            potential().toFixed(2)+"\n\n";

        if(strongest){
            stats.textContent+=
                "STRONGEST STORM\n"+
                strongest.stage+"\n"+
                "Wind: "+
                strongest.wind.toFixed(1)+" mph\n"+
                "Pressure: "+
                strongest.wxPressure.toFixed(1)+
                " hPa\n"+
                "Width: "+
                (strongest.width||0)+" m\n"+
                "Type: "+
                (strongest.wxType==="cyclone"
                    ?category(strongest.wind)
                    :ef(strongest.wind)+
                    " wind equivalent")+"\n";

            if(strongest.wind>65)
                stats.textContent+=
                    "SIMULATED WEATHER WARNING\n";
        }

        if(v){
            stats.textContent+=
                "\nCHASE VEHICLE\n"+
                v.team+" / "+v.vehicleType+"\n"+
                "Health: "+v.health.toFixed(0)+"%\n"+
                "Fuel: "+v.fuel.toFixed(0)+"%\n"+
                "Anchors: "+
                (v.anchor?"DEPLOYED":"OFF")+"\n"+
                "Local wind: "+
                (v.localWind||0).toFixed(0)+" mph\n"+
                "WASD Drive | G Anchor\n"+
                "P Probe | H Lights | V Switch\n";
        }

        stats.textContent+=
            "\nDamage records: "+W.damage.length;

        if(body.style.display!=="none"){
            renderRadar();
            renderSounding();
        }
    },500);
}

// ==========================================
// MAIN SIMULATION LOOP
// ==========================================

let lastTick=-1;

setInterval(()=>{
    if(typeof pixelTicks==="undefined") return;

    if(pixelTicks===lastTick) return;

    lastTick=pixelTicks;
    W.frame++;

    if(W.frame%20===0) cleanup();

    if(!C.running) return;

    const interval=
        C.adaptive && W.fps<30?24:8;

    if(W.frame%interval===0){
        updateAtmosphere();
    }

    if(W.frame%80===0){
        automaticWeather();
    }

    if(W.frame%200===0){
        C.hour=(C.hour+0.05)%24;
    }
},40);

if(document.body){
    createDashboard();
}else{
    window.addEventListener(
        "load",createDashboard
    );
}

console.log(
    "WX7 EXTREME WEATHER UNIVERSE LOADED"
);

console.log(
    "SCTI & MFT RESEARCH EDITION"
);

})();
