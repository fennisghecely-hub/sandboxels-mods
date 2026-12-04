
(function(){
"use strict";

// ==================================================
// WX6 EARTH ENGINE - EXTREME EDITION
// Educational planetary weather simulation
// Standalone Sandboxels mod
// ==================================================

const A={
    resolution:128,
    particles:70,
    updateInterval:8,
    temperature:30,
    dewpoint:23,
    cape:3500,
    cin:25,
    shear:55,
    srh:300,
    sst:29,
    pressure:1013,
    latitude:35,
    season:0,
    hour:12,
    enso:0,
    maxWind:350,
    maxStorms:5,
    automatic:true,
    destruction:true,
    running:true
};

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rand=(a,b)=>a+Math.random()*(b-a);
const TAU=Math.PI*2;
const valid=(x,y)=>!outOfBounds(x,y);

const storms=new Set();

let N=128;
let G={};
let B={};
let terrain;
let ocean;
let frame=0;
let lastTick=-1;

const fields=[
    "temp","moisture","pressure",
    "u","v","lift","vorticity",
    "rain","sst","currentU","currentV"
];

function ready(){
    return typeof pixelMap!=="undefined" &&
           typeof width!=="undefined" &&
           typeof height!=="undefined" &&
           typeof pixelTicks!=="undefined";
}

function index(x,y){
    x=(x+N)%N;
    y=clamp(y,0,N-1);
    return y*N+x;
}

function location(x,y){
    return index(
        clamp(Math.floor(x/Math.max(1,width)*N),0,N-1),
        clamp(Math.floor(y/Math.max(1,height)*N),0,N-1)
    );
}

// ==================================================
// PLANET GENERATION
// ==================================================

function initialize(){

    N=A.resolution;

    G={};
    B={};

    for(const name of fields){
        G[name]=new Float32Array(N*N);
        B[name]=new Float32Array(N*N);
    }

    terrain=new Float32Array(N*N);
    ocean=new Uint8Array(N*N);

    for(let y=0;y<N;y++){
        const lat=90-y/(N-1)*180;

        for(let x=0;x<N;x++){

            const i=index(x,y);
            const lon=x/N*TAU;

            // Synthetic continents

            const land=
                Math.sin(lon*2+lat*.025)+
                Math.cos(lon*3-lat*.04)*.5+
                Math.sin(lon*7+lat*.08)*.18;

            ocean[i]=land<.05?1:0;

            terrain[i]=ocean[i]?0:
                Math.max(0,land*1300);

            G.temp[i]=
                A.temperature-
                Math.abs(lat)*.55-
                terrain[i]*.0065;

            G.moisture[i]=
                ocean[i]?.85:.45;

            G.pressure[i]=
                A.pressure+rand(-3,3);

            G.sst[i]=
                A.sst-Math.abs(lat)*.42;

            G.u[i]=
                Math.abs(lat)<30?-5:
                Math.abs(lat)<60?8:-3;

            G.v[i]=0;
        }
    }
}

initialize();

// ==================================================
// REAL GAME TERRAIN SAMPLING
// ==================================================

function sampleTerrain(){

    if(!ready())return;

    for(let k=0;k<120;k++){

        const gx=Math.floor(rand(0,N));
        const gy=Math.floor(rand(0,N));

        const x=clamp(
            Math.floor(gx/N*width),0,width-1
        );

        const y=clamp(
            Math.floor(gy/N*height),0,height-1
        );

        const p=pixelMap[x]?.[y];

        if(!p)continue;

        const i=index(gx,gy);

        if(p.element==="water"||
           p.element==="salt_water"){

            ocean[i]=1;
            terrain[i]=0;

        }else if([
            "rock","stone","dirt","sand",
            "grass","mountain"
        ].includes(p.element)){

            ocean[i]=0;

            terrain[i]=
                (1-y/Math.max(1,height))*2500;
        }
    }
}

// ==================================================
// ATMOSPHERIC DYNAMICS
// ==================================================

function atmosphere(){

    if(!A.running||!ready())return;

    if(lastTick===pixelTicks)return;

    lastTick=pixelTicks;

    if(N!==A.resolution)initialize();

    frame++;

    A.hour=(A.hour+.025)%24;
    A.season=(A.season+.00003)%1;

    const seasonalTilt=
        23.44*Math.sin(A.season*TAU);

    const sunlight=
        Math.cos((A.hour-12)/24*TAU);

    for(let y=0;y<N;y++){

        const lat=90-y/(N-1)*180;
        const absLat=Math.abs(lat);

        // Scaled Coriolis parameter
        const coriolis=
            Math.sin(lat*Math.PI/180)*.018;

        // Idealized circulation belts
        const trade=
            absLat<30?-5:
            absLat<60?7:-3;

        // Idealized subtropical and polar jets
        const jet=
            17*Math.exp(
                -Math.pow((absLat-32)/9,2)
            )+
            22*Math.exp(
                -Math.pow((absLat-58)/8,2)
            );

        for(let x=0;x<N;x++){

            const i=index(x,y);

            const l=index(x-1,y);
            const r=index(x+1,y);
            const t=index(x,y-1);
            const b=index(x,y+1);

            const dpdx=
                (G.pressure[r]-G.pressure[l])*.5;

            const dpdy=
                (G.pressure[b]-G.pressure[t])*.5;

            const div=
                (G.u[r]-G.u[l]+
                 G.v[b]-G.v[t])*.5;

            const vort=
                (G.v[r]-G.v[l]-
                 G.u[b]+G.u[t])*.5;

            let u=G.u[i]-dpdx*.06+
                coriolis*G.v[i];

            let v=G.v[i]-dpdy*.06-
                coriolis*G.u[i];

            u+=(trade+jet-u)*.012;

            // Terrain drag
            const drag=ocean[i]?.995:
                1-clamp(terrain[i]/15000,.015,.18);

            u=clamp(u*drag,-65,65);
            v=clamp(v*drag,-65,65);

            // Semi-Lagrangian advection

            const sx=x-u*.025;
            const sy=clamp(y-v*.025,0,N-1);

            const x0=Math.floor(sx);
            const y0=Math.floor(sy);

            const fx=sx-x0;
            const fy=sy-y0;

            function advect(name){

                const f=G[name];

                return (
                    f[index(x0,y0)]*(1-fx)+
                    f[index(x0+1,y0)]*fx
                )*(1-fy)+(
                    f[index(x0,y0+1)]*(1-fx)+
                    f[index(x0+1,y0+1)]*fx
                )*fy;
            }

            // Solar heating and seasons

            const climate=
                A.temperature-
                Math.abs(lat-seasonalTilt)*.48-
                terrain[i]*.0065+
                sunlight*(ocean[i]?1.5:5);

            let temp=
                advect("temp")*.992+
                climate*.008;

            // Ocean circulation

            const currentU=ocean[i]?
                trade*.12+
                Math.sin(y/N*TAU)*.6:0;

            const currentV=ocean[i]?
                Math.sin(x/N*TAU)*.35:0;

            const ox=Math.round(x-currentU);
            const oy=Math.round(y-currentV);

            let sst=
                G.sst[index(ox,oy)]*.995+
                (A.sst-absLat*.4)*.005;

            // ENSO-inspired tropical temperature anomaly

            if(absLat<15&&ocean[i])
                sst+=A.enso*.002;

            sst=clamp(sst,-2,35);

            // Evaporation and atmospheric moisture

            let moisture=advect("moisture");

            if(ocean[i]){
                moisture+=
                    Math.max(0,sst-10)*.0006;
            }else{
                moisture-=.0008;
            }

            // Orographic lifting

            const slopeX=
                (terrain[r]-terrain[l])/1000;

            const slopeY=
                (terrain[b]-terrain[t])/1000;

            const mountainLift=
                Math.max(0,u*slopeX+v*slopeY)*.05;

            const thermalLift=
                Math.max(0,temp-climate)*.04;

            const convergence=
                Math.max(0,-div)*.15;

            const lift=clamp(
                convergence+
                mountainLift+
                thermalLift+
                moisture*A.cape/6500-
                A.cin/350,
                0,4
            );

            const rain=clamp(
                (moisture-.58)*lift,
                0,1
            );

            moisture=clamp(
                moisture-rain*.018,
                0,1
            );

            temp-=rain*.035;

            // Pressure tendency

            const pressure=clamp(
                G.pressure[i]-
                div*.035-
                lift*.012+
                (A.pressure-G.pressure[i])*.003,
                850,1060
            );

            B.temp[i]=temp;
            B.moisture[i]=moisture;
            B.pressure[i]=pressure;
            B.u[i]=u;
            B.v[i]=v;
            B.lift[i]=lift;
            B.vorticity[i]=vort;
            B.rain[i]=rain;
            B.sst[i]=sst;
            B.currentU[i]=currentU;
            B.currentV[i]=currentV;
        }
    }

    const old=G;
    G=B;
    B=old;

    if(frame%20===0)sampleTerrain();

    if(A.automatic&&frame%30===0)
        naturalWeather();
}

// ==================================================
// SANDBOXELS PIXEL UTILITIES
// ==================================================

function put(e,x,y){

    x=Math.round(x);
    y=Math.round(y);

    if(elements[e]&&valid(x,y)&&isEmpty(x,y)){
        createPixel(e,x,y);
        return pixelMap[x][y];
    }

    return null;
}

function visual(name,color,life){

    elements["wx6_"+name]={
        color,
        category:"weather",
        hidden:true,
        state:"gas",
        behavior:behaviors.WALL,

        tick(p){

            if(pixelTicks-p.start>life)
                deletePixel(p.x,p.y);
        }
    };
}

visual("cloud",["#343d48","#53616c","#89939c"],35);
visual("funnel",["#34393e","#51595e","#747c81"],14);
visual("vortex",["#20262b","#363e44"],10);
visual("debris",["#68523e","#8e795d"],20);
visual("rainband",["#8499a9","#b4c1ca"],30);
visual("dustcloud",["#9d8055","#c0a477"],30);
visual("frontcloud",["#778795","#a1adb6"],25);

// ==================================================
// WEATHER DIAGNOSTICS
// ==================================================

function humidity(){

    const es=t=>
        Math.exp(17.625*t/(243.04+t));

    return clamp(
        100*es(A.dewpoint)/es(A.temperature),
        0,100
    );
}

function lcl(){

    return Math.max(
        0,125*(A.temperature-A.dewpoint)
    );
}

function stp(){

    return clamp(A.cape/1500,0,3)*
        clamp(A.srh/150,0,4)*
        clamp(A.shear/40,0,1.5)*
        clamp((2000-lcl())/1000,0,1)*
        clamp((200-A.cin)/150,0,1);
}

function ef(v){

    if(v<65)return "Below EF0";
    if(v<=85)return "EF0";
    if(v<=110)return "EF1";
    if(v<=135)return "EF2";
    if(v<=165)return "EF3";
    if(v<=200)return "EF4";

    return "EF5";
}

function category(v){

    if(v<39)return "TD";
    if(v<74)return "TS";
    if(v<96)return "CAT 1";
    if(v<111)return "CAT 2";
    if(v<130)return "CAT 3";
    if(v<157)return "CAT 4";

    return "CAT 5";
}

// ==================================================
// WIND AND STRUCTURAL DAMAGE
// ==================================================

const resistance={
    leaves:40,
    plant:45,
    sand:55,
    glass:75,
    wood:100,
    dirt:125,
    brick:145,
    concrete:190,
    rock:235,
    iron:250,
    steel:270
};

const fragments={
    leaves:"dead_plant",
    plant:"dead_plant",
    glass:"glass_shard",
    wood:"sawdust",
    dirt:"dust",
    brick:"sand",
    concrete:"gravel",
    rock:"gravel"
};

function damage(x,y,mph,dx,dy,p){

    if(!A.destruction)return;

    x=Math.round(x);
    y=Math.round(y);

    if(!valid(x,y)||isEmpty(x,y))return;

    const q=pixelMap[x][y];

    if(!q||q.element.startsWith("wx6_"))
        return;

    const limit=resistance[q.element];

    if(limit===undefined||mph<limit)return;

    const force=clamp(
        (mph-limit)/180,0,.9
    );

    if(Math.random()>force)return;

    const fragment=fragments[q.element];

    if(fragment&&elements[fragment]){

        changePixel(q,fragment);

        p.debris=(p.debris||0)+1;
        p.damageCount=(p.damageCount||0)+1;

        p.damageEstimate=Math.max(
            p.damageEstimate||0,limit
        );
    }

    const nx=x+Math.round(dx);
    const ny=y+Math.round(dy);

    if(valid(nx,ny)&&isEmpty(nx,ny))
        tryMove(q,nx,ny);
}

function ground(x,y){

    for(let d=1;d<250;d++){

        if(!valid(x,y+d))return d-1;

        const q=pixelMap[x][y+d];

        if(q&&[
            "dirt","grass","sand",
            "rock","stone","mud"
        ].includes(q.element))
            return d-1;
    }

    return 250;
}

function track(p,life){

    storms.add(p);

    if(pixelTicks-p.start>life){

        storms.delete(p);
        deletePixel(p.x,p.y);

        return false;
    }

    p.debris=(p.debris||0)*.97;

    return true;
}

function moveStorm(p,dx){

    const nx=p.x+dx;

    if(valid(nx,p.y)&&isEmpty(nx,p.y))
        tryMove(p,nx,p.y);
}

// ==================================================
// SUPERCELLS AND TORNADOES
// ==================================================

const shapes={
    rope:[5,2],
    cone:[30,5],
    stovepipe:[25,23],
    wedge:[65,58],
    multi_vortex:[60,52],
    drill_bit:[9,5]
};

function stormCloud(p){

    const energy=clamp(p.energy||.3,.15,1);

    for(let i=0;i<45;i++){

        const a=rand(0,TAU);
        const r=Math.sqrt(Math.random());

        put("wx6_cloud",
            p.x+Math.cos(a)*75*r*energy,
            p.y-12+Math.sin(a)*15*r);
    }

    // Anvil
    for(let i=0;i<15;i++)
        put("wx6_cloud",
            p.x+rand(-20,100)*energy,
            p.y-rand(24,32));

    // Forward flank precipitation
    for(let i=0;i<4;i++)
        put("water",
            p.x+rand(25,75),p.y+10);

    // Hail
    if(A.cape>1800&&Math.random()<.08)
        put("ice",p.x+45,p.y+8);

    // Lightning
    if(Math.random()<.002)
        put("lightning",p.x+60,p.y+10);
}

function tornado(p,age){

    if(p.fixedShape){
        p.shape=p.fixedShape;
    }else{
        // Shape also depends on moisture and size
        const i=location(p.x,p.y);
        const q=G.moisture[i];

        p.shape=p.windMPH<65?"rope":
            q<.4?"drill_bit":
            q<.6?"cone":
            q<.75?"stovepipe":"wedge";
    }

    const dims=shapes[p.shape]||shapes.cone;
    const h=ground(p.x,p.y);

    const scale=clamp(
        p.windMPH/150,.15,1
    )*(p.sizeMultiplier||1);

    const top=dims[0]*scale;
    const base=dims[1]*scale;

    const len=Math.floor(
        h*clamp(p.windMPH/95,0,1)
    );

    p.widthMeters=Math.round(base*2*25);

    for(let i=0;i<A.particles&&len>0;i++){

        const z=rand(0,len);
        const t=z/len;

        const w=top+(base-top)*t;

        const bend=Math.sin(
            z*.08-age*.045
        )*(p.shape==="rope"?9:3);

        put("wx6_funnel",
            p.x+bend+rand(-w,w),
            p.y+z);
    }

    // Multiple suction vortices

    if(p.windMPH>150&&
        ["wedge","multi_vortex"].includes(p.shape)){

        for(let v=0;v<5;v++){

            const angle=age*.065+v*TAU/5;

            for(let i=0;i<7;i++)
                put("wx6_vortex",
                    p.x+Math.cos(angle)*base*.7+
                    rand(-3,3),
                    p.y+rand(len*.45,len));
        }
    }

    // Rankine-inspired wind profile

    const core=Math.max(2,base*.55);

    if(h>0&&len>=h*.85){

        for(let i=0;i<20;i++)
            put("wx6_debris",
                p.x+rand(-base-8,base+8),
                p.y+h-rand(0,8));

        for(let i=0;i<85;i++){

            const dx=rand(-base*1.5,base*1.5);
            const r=Math.abs(dx);

            const mph=p.windMPH*
                (r<core?r/core:core/Math.max(r,1));

            damage(
                p.x+dx,
                p.y+rand(0,h+8),
                mph,
                -Math.sign(dx)*2,
                -Math.ceil(mph/100),
                p
            );
        }
    }
}

function supercell(p){

    if(!track(p,8000))return;

    const age=pixelTicks-p.start;

    if(age%5)return;

    const i=location(p.x,p.y);

    p.kind="Supercell";
    p.windMPH=p.windMPH||0;

    const energy=clamp(
        A.cape/5000*.6+
        G.lift[i]*.15+
        G.moisture[i]*.25-
        A.cin/350,
        0,1
    );

    p.energy=energy;

    const rotation=
        A.srh/400*.5+
        A.shear/70*.3+
        Math.abs(G.vorticity[i])*.2;

    const favorable=
        energy>.3&&rotation>.35&&
        A.shear>20&&A.cin<150;

    const growth=clamp(
        (age-250)/400,0,1
    );

    const decay=clamp(
        (8000-age)/1000,0,1
    );

    let target=favorable?
        Math.min(
            p.maxWind||A.maxWind,
            stp()*35+energy*80
        )*growth*decay:0;

    // Cyclic tornadogenesis

    const cycle=Math.max(0,age-500)%2100;

    if(cycle>1650)target*=.15;

    p.windMPH+=(target-p.windMPH)*.035;

    p.peakWind=Math.max(
        p.peakWind||0,p.windMPH
    );

    p.rating=ef(p.windMPH);

    p.stage=age<250?"Developing updraft":
        !favorable?"Non-tornadic":
        cycle>1650?"Occlusion / recycling":
        p.windMPH<65?"Tornadogenesis":
        "Mature tornado";

    G.pressure[i]=clamp(
        G.pressure[i]-energy*.04,
        850,1060
    );

    p.pressure=G.pressure[i];

    stormCloud(p);

    if(p.windMPH>30)tornado(p,age);
    else p.widthMeters=0;

    // Supercell splitting

    if(age>400&&age<900&&
        !p.split&&A.shear>45&&
        storms.size<A.maxStorms&&
        Math.random()<.006){

        const child=put(
            "wx6_supercell",
            p.x-55,p.y-8
        );

        if(child){
            child.direction=-1;
            child.maxWind=180;
            child.split=true;
            p.split=true;
        }
    }

    if(age%60===0)
        moveStorm(p,p.direction||1);
}

// ==================================================
// TROPICAL CYCLONES
// ==================================================

function cyclone(p){

    if(!track(p,10000))return;

    const age=pixelTicks-p.start;

    if(age%5)return;

    const i=location(p.x,p.y);

    p.kind="Tropical cyclone";
    p.windMPH=p.windMPH||25;

    let water=0;

    for(let k=0;k<25;k++){

        const x=Math.round(p.x+rand(-40,40));
        const y=Math.round(p.y+rand(10,65));

        if(valid(x,y)&&[
            "water","salt_water"
        ].includes(pixelMap[x][y]?.element))
            water++;
    }

    const oceanFraction=Math.max(
        water/25,ocean[i]*.6
    );

    const heat=clamp(
        (A.sst-26)/5,0,1
    );

    const shearPenalty=clamp(
        1-A.shear/45,0,1
    );

    const favorable=
        oceanFraction>.15&&
        A.sst>=26.5&&
        A.shear<25&&
        Math.abs(A.latitude)>4;

    let target=favorable?
        25+180*heat*shearPenalty*
        humidity()/100:25;

    target=Math.min(
        target,p.maxWind||195
    );

    const replacement=
        p.windMPH>110&&age%2200>1600;

    if(replacement)target*=.78;

    target*=clamp(
        (10000-age)/1000,0,1
    );

    p.windMPH+=(target-p.windMPH)*.02;

    p.peakWind=Math.max(
        p.peakWind||0,p.windMPH
    );

    p.rating=category(p.windMPH);

    p.stage=replacement?
        "Eyewall replacement":
        favorable?"Ocean intensification":
        "Weakening / land interaction";

    p.pressure=Math.round(
        A.pressure-p.windMPH*.48
    );

    G.pressure[i]=clamp(
        G.pressure[i]-.05,850,1060
    );

    // Ocean cooling feedback
    if(favorable)
        G.sst[i]=Math.max(
            20,G.sst[i]-.003
        );

    const r=clamp(
        20+p.windMPH*.4,20,100
    );

    const eye=r*.16;

    p.widthMeters=Math.round(r*2*1000);

    const spin=A.latitude>=0?1:-1;

    for(let k=0;k<A.particles;k++){

        const a=rand(0,TAU);
        const d=rand(eye,r);

        const spiral=Math.sin(
            a*3+d*.12-age*.035*spin
        );

        const wall=d<eye*1.8;

        const outer=replacement&&
            d>eye*2.5&&d<eye*3.1;

        if(wall||outer||spiral>.25)
            put("wx6_rainband",
                p.x+Math.cos(a)*d,
                p.y+Math.sin(a)*d*.8);
    }

    for(let k=0;k<5;k++)
        put("water",
            p.x+rand(-r,r),
            p.y+rand(-r,r));

    // Tangential wind field

    for(let k=0;k<60;k++){

        const a=rand(0,TAU);
        const d=rand(eye,r);

        const mph=p.windMPH*
            clamp(eye*1.8/d,.15,1);

        damage(
            p.x+Math.cos(a)*d,
            p.y+Math.sin(a)*d,
            mph,
            -Math.sin(a)*3*spin,
            Math.cos(a)*3*spin,
            p
        );
    }

    // Simplified coastal flooding

    if(oceanFraction>.15&&p.windMPH>74){

        for(let k=0;k<4;k++)
            put("water",
                p.x+rand(-r,r),
                p.y+ground(p.x,p.y)-2);
    }

    if(age%100===0)
        moveStorm(p,-1);
}

// ==================================================
// OTHER WEATHER HAZARDS
// ==================================================

function hazard(p){

    const life=p.duration||2000;

    if(!track(p,life))return;

    const age=pixelTicks-p.start;

    if(age%8)return;

    p.kind=p.event;

    p.windMPH=(p.maxWind||40)*
        Math.sin(Math.PI*age/life);

    p.peakWind=Math.max(
        p.peakWind||0,p.windMPH
    );

    p.stage="Active";
    p.rating="Weather event";

    const radius=p.radius||50;

    p.widthMeters=radius*50;

    for(let k=0;k<25;k++)
        put(
            p.event==="Dust storm"?
                "wx6_dustcloud":"wx6_cloud",
            p.x+rand(-radius,radius),
            p.y+rand(-10,10)
        );

    const snow=
        p.event==="Blizzard"||
        p.event==="Snowstorm";

    const rain=[
        "Monsoon","Flash flood",
        "Derecho","Microburst",
        "Extratropical cyclone"
    ].includes(p.event);

    if(snow||rain){

        for(let k=0;k<8;k++)
            put(snow?"snow":"water",
                p.x+rand(-radius,radius),
                p.y+10);
    }

    if(p.event==="Dust storm"){

        for(let k=0;k<5;k++)
            put("dust",
                p.x+rand(-radius,radius),
                p.y+rand(5,30));
    }

    if(p.event==="Heat wave"){

        for(let k=0;k<25;k++){

            const x=Math.round(
                p.x+rand(-radius,radius)
            );

            const y=Math.round(
                p.y+rand(0,60)
            );

            if(valid(x,y)&&pixelMap[x][y])
                pixelMap[x][y].temp+=.4;
        }
    }

    const h=ground(p.x,p.y);

    for(let k=0;k<45;k++){

        const dx=rand(-radius,radius);

        damage(
            p.x+dx,
            p.y+rand(0,h),
            p.windMPH,
            Math.sign(dx)*3,
            p.event==="Microburst"?2:0,
            p
        );
    }

    if(age%80===0)moveStorm(p,1);
}

// ==================================================
// ELEMENT REGISTRATION
// ==================================================

function register(name,color,properties,tick){

    elements["wx6_"+name]={
        color,
        category:"weather",
        state:"gas",
        behavior:behaviors.WALL,
        properties,
        tick
    };
}

register("supercell","#414b55",{
    windMPH:0,
    maxWind:350
},supercell);

const speeds=[75,98,123,150,185,350];

for(const shape of Object.keys(shapes)){

    for(let i=0;i<6;i++){

        register(
            shape+"_ef"+i,
            "#363e47",
            {
                fixedShape:shape,
                windMPH:0,
                maxWind:speeds[i]
            },
            supercell
        );
    }
}

const tropical=[
    ["tropical_depression",35],
    ["tropical_storm",65],
    ["hurricane_cat1",90],
    ["hurricane_cat2",105],
    ["hurricane_cat3",125],
    ["hurricane_cat4",150],
    ["hurricane_cat5",195],
    ["super_typhoon",200]
];

for(const [name,mph] of tropical){

    register(name,"#537b9d",{
        windMPH:25,
        maxWind:mph
    },cyclone);
}

register("waterspout","#728c9e",{
    fixedShape:"rope",
    windMPH:0,
    maxWind:90
},supercell);

register("landspout","#857d70",{
    fixedShape:"rope",
    windMPH:0,
    maxWind:85
},supercell);

const hazards=[
    ["derecho","Derecho",140,100,2200],
    ["microburst","Microburst",120,35,600],
    ["blizzard","Blizzard",65,100,2500],
    ["snowstorm","Snowstorm",35,80,2200],
    ["monsoon","Monsoon",45,110,3000],
    ["flash_flood","Flash flood",25,65,1800],
    ["dust_storm","Dust storm",75,80,2200],
    ["heat_wave","Heat wave",15,100,3000],
    ["extratropical_cyclone",
        "Extratropical cyclone",100,100,3000]
];

for(const [name,event,mph,radius,duration] of hazards){

    register(name,"#78858d",{
        event,
        maxWind:mph,
        radius,
        duration
    },hazard);
}

// ==================================================
// WEATHER FRONTS
// ==================================================

function front(p){

    const age=pixelTicks-p.start;

    if(age>3000){
        deletePixel(p.x,p.y);
        return;
    }

    if(age%10)return;

    const i=location(p.x,p.y);

    if(p.frontType==="cold"){
        G.temp[i]-=.08;
        G.lift[i]+= .08;
    }

    if(p.frontType==="warm"){
        G.temp[i]+=.06;
        G.moisture[i]=clamp(
            G.moisture[i]+.01,0,1
        );
    }

    if(p.frontType==="dryline"){
        G.moisture[i]=Math.max(
            0,G.moisture[i]-.015
        );
    }

    if(p.frontType==="occluded"){
        G.lift[i]+=.04;
        G.rain[i]=clamp(
            G.rain[i]+.03,0,1
        );
    }

    for(let k=0;k<15;k++)
        put("wx6_frontcloud",
            p.x+rand(-50,50),
            p.y+rand(-5,5));

    if(A.cape>1200&&A.cin<100&&
        storms.size<A.maxStorms&&
        Math.random()<.015){

        put("wx6_supercell",
            p.x+rand(-35,35),
            p.y-15);
    }

    if(age%80===0&&
        p.frontType!=="stationary")
        moveStorm(p,1);
}

const fronts=[
    ["cold_front","cold","#3875c8"],
    ["warm_front","warm","#ce4848"],
    ["dryline","dryline","#c3a063"],
    ["stationary_front","stationary","#927ba7"],
    ["occluded_front","occluded","#a153bd"]
];

for(const [name,type,color] of fronts){

    register(name,color,{
        frontType:type
    },front);
}

// ==================================================
// TERRAIN TOOLS
// ==================================================

function terrainTool(name,color,callback){

    register(name,color,{},p=>{

        const cx=Math.floor(p.x/width*N);
        const cy=Math.floor(p.y/height*N);

        for(let dy=-5;dy<=5;dy++){

            for(let dx=-5;dx<=5;dx++){

                if(dx*dx+dy*dy>25)continue;

                callback(index(cx+dx,cy+dy));
            }
        }

        deletePixel(p.x,p.y);
    });
}

terrainTool("mountain_builder","#817d76",i=>{

    terrain[i]=3500;
    ocean[i]=0;
});

terrainTool("ocean_builder","#326aab",i=>{

    terrain[i]=0;
    ocean[i]=1;
    G.sst[i]=A.sst;
    G.moisture[i]=.9;
});

terrainTool("desert_builder","#c7a46d",i=>{

    terrain[i]=100;
    ocean[i]=0;
    G.moisture[i]=.1;
    G.temp[i]+=5;
});

terrainTool("forest_builder","#41784a",i=>{

    terrain[i]=150;
    ocean[i]=0;
    G.moisture[i]=.85;
});

terrainTool("low_pressure","#b44b6d",i=>{

    G.pressure[i]=970;
    G.lift[i]=2;
});

terrainTool("high_pressure","#4b79b4",i=>{

    G.pressure[i]=1035;
    G.lift[i]=0;
});

terrainTool("moisture_source","#4bb8c2",i=>{

    G.moisture[i]=1;
});

// ==================================================
// NATURAL WEATHER GENERATION
// ==================================================

function cleanStorms(){

    for(const p of storms){

        if(!valid(p.x,p.y)||
            pixelMap[p.x]?.[p.y]!==p)
            storms.delete(p);
    }
}

function naturalWeather(){

    cleanStorms();

    if(storms.size>=A.maxStorms)return;

    for(let k=0;k<12;k++){

        const gx=Math.floor(rand(0,N));
        const gy=Math.floor(rand(0,N));

        const i=index(gx,gy);

        const x=Math.floor(gx/N*width);
        const y=Math.floor(gy/N*height);

        if(!valid(x,y)||!isEmpty(x,y))
            continue;

        const nearby=[...storms].some(p=>
            Math.hypot(p.x-x,p.y-y)<50
        );

        if(nearby)continue;

        let event=null;

        if(G.lift[i]>.6&&
            G.moisture[i]>.65&&
            A.cape>1500&&
            A.shear>25){

            event="supercell";

        }else if(ocean[i]&&
            G.sst[i]>27&&
            A.shear<20&&
            G.moisture[i]>.7){

            event="tropical_storm";

        }else if(G.temp[i]<-5&&
            G.moisture[i]>.65){

            event="snowstorm";

        }else if(G.temp[i]>38&&
            G.moisture[i]<.35){

            event="heat_wave";

        }else if(G.rain[i]>.6){

            event="monsoon";

        }else if(G.moisture[i]<.2&&
            Math.hypot(G.u[i],G.v[i])>12){

            event="dust_storm";
        }

        if(event&&Math.random()<.08){

            put("wx6_"+event,x,y);
            break;
        }
    }
}

// ==================================================
// HISTORICAL-INSPIRED STORM SCENARIOS
// ==================================================

register("el_reno_2013","#392e43",{
    fixedShape:"multi_vortex",
    sizeMultiplier:1.5,
    maxWind:300,
    windMPH:0
},supercell);

register("bridge_creek_1999","#302b38",{
    fixedShape:"wedge",
    maxWind:320,
    windMPH:0
},supercell);

register("el_reno_2011","#433342",{
    fixedShape:"wedge",
    maxWind:300,
    windMPH:0
},supercell);

register("tristate_1925","#453d49",{
    fixedShape:"wedge",
    sizeMultiplier:1.15,
    maxWind:260,
    windMPH:0
},supercell);

register("haiyan_2013","#365b83",{
    windMPH:30,
    maxWind:195
},cyclone);

register("patricia_2015","#354a79",{
    windMPH:30,
    maxWind:215
},cyclone);

register("outbreak","#a13aaf",{},p=>{

    for(let k=0;k<3;k++){

        if(storms.size+k>=A.maxStorms)break;

        put("wx6_supercell",
            p.x+(k-1)*90,p.y-5);
    }

    deletePixel(p.x,p.y);
});

// ==================================================
// PLANETARY ENGINE CLOCK
// ==================================================

setInterval(()=>{

    if(!ready()||!A.running)return;

    if(pixelTicks%Math.max(1,A.updateInterval)===0)
        atmosphere();

},35);

// ==================================================
// WEATHER LABORATORY INTERFACE
// ==================================================

function dashboard(){

    if(document.getElementById("wx6_panel"))
        return;

    const panel=document.createElement("div");

    panel.id="wx6_panel";

    panel.style.cssText=
        "position:fixed;right:8px;top:55px;"+
        "width:275px;max-height:88vh;"+
        "overflow:auto;background:#101820;"+
        "color:#c8f8d3;padding:10px;"+
        "font:12px monospace;z-index:9999;"+
        "border:1px solid #56766a;";

    panel.innerHTML=`
        <b>WX6 EARTH ENGINE</b>
        <button id="wx6_toggle">Minimize</button>

        <div id="wx6_body">

        <pre id="wx6_stats"></pre>

        <div id="wx6_warning"></div>

        <select id="wx6_mode">
            <option value="terrain">Planet terrain</option>
            <option value="ref">Reflectivity</option>
            <option value="vel">Velocity</option>
            <option value="cc">Correlation coefficient</option>
            <option value="ir">Infrared proxy</option>
            <option value="temp">Temperature</option>
            <option value="pressure">Pressure</option>
            <option value="moisture">Moisture</option>
            <option value="vorticity">Vorticity</option>
            <option value="jet">Jet streams</option>
            <option value="sst">Ocean temperature</option>
            <option value="currents">Ocean currents</option>
            <option value="lift">Atmospheric lift</option>
        </select>

        <canvas id="wx6_map"
            width="265" height="180"></canvas>

        <div id="wx6_forecast"></div>

        <hr>

        <select id="wx6_quality">
            <option value="32">Performance 32</option>
            <option value="64">Balanced 64</option>
            <option value="128" selected>Extreme 128</option>
            <option value="256">Ultimate 256</option>
        </select>

        <div id="wx6_controls"></div>

        <label>
            <input type="checkbox"
                id="wx6_auto" checked>
            Natural storms
        </label>

        <label>
            <input type="checkbox"
                id="wx6_damage" checked>
            Damage
        </label>

        <hr>

        <button id="wx6_severe">Outbreak</button>
        <button id="wx6_tropical">Tropical</button>
        <button id="wx6_winter">Winter</button>
        <button id="wx6_desert">Desert</button>
        <button id="wx6_stable">Stable</button>

        <hr>

        <button id="wx6_pause">Pause atmosphere</button>
        <button id="wx6_reset">Reset planet</button>

        </div>
    `;

    document.body.appendChild(panel);

    const $=id=>document.getElementById(id);

    const controls=[
        ["temperature","Temperature C",-20,45,1],
        ["dewpoint","Dew point C",-30,32,1],
        ["cape","CAPE J/kg",0,7000,50],
        ["cin","CIN magnitude",0,400,5],
        ["shear","Wind shear kt",0,100,1],
        ["srh","SRH m2/s2",0,800,10],
        ["sst","Sea temperature C",0,35,.5],
        ["pressure","Pressure hPa",950,1050,1],
        ["latitude","Latitude",-80,80,1],
        ["season","Season",0,1,.01],
        ["hour","Local hour",0,23.99,.1],
        ["enso","ENSO anomaly",-3,3,.1],
        ["particles","Particles",15,150,5],
        ["updateInterval","Update interval",2,30,1],
        ["maxStorms","Natural storm limit",1,10,1]
    ];

    const inputs={};

    for(const [key,label,min,max,step] of controls){

        const div=document.createElement("div");
        const title=document.createElement("div");
        const input=document.createElement("input");

        input.type="range";
        input.min=min;
        input.max=max;
        input.step=step;
        input.value=A[key];

        input.style.width="100%";

        title.textContent=label+": "+A[key];

        input.oninput=()=>{

            A[key]=Number(input.value);

            A.dewpoint=Math.min(
                A.dewpoint,A.temperature
            );

            refresh();
        };

        div.appendChild(title);
        div.appendChild(input);

        inputs[key]={input,title,label};

        $("wx6_controls").appendChild(div);
    }

    function refresh(){

        for(const key of Object.keys(inputs)){

            inputs[key].input.value=A[key];

            inputs[key].title.textContent=
                inputs[key].label+": "+
                Number(A[key].toFixed(2));
        }
    }

    function preset(values){

        Object.assign(A,values);
        initialize();
        refresh();
    }

    $("wx6_quality").onchange=e=>{

        A.resolution=Number(e.target.value);
        initialize();
    };

    $("wx6_auto").onchange=e=>
        A.automatic=e.target.checked;

    $("wx6_damage").onchange=e=>
        A.destruction=e.target.checked;

    $("wx6_severe").onclick=()=>preset({

        temperature:33,
        dewpoint:26,
        cape:5500,
        cin:10,
        shear:75,
        srh:500,
        latitude:35,
        season:.25
    });

    $("wx6_tropical").onclick=()=>preset({

        temperature:30,
        dewpoint:29,
        cape:2000,
        cin:10,
        shear:5,
        srh:50,
        sst:32,
        latitude:12
    });

    $("wx6_winter").onclick=()=>preset({

        temperature:-10,
        dewpoint:-12,
        cape:100,
        cin:100,
        shear:45,
        srh:50,
        latitude:55,
        season:.75
    });

    $("wx6_desert").onclick=()=>preset({

        temperature:44,
        dewpoint:5,
        cape:200,
        cin:150,
        shear:25,
        srh:30,
        latitude:25
    });

    $("wx6_stable").onclick=()=>preset({

        temperature:20,
        dewpoint:10,
        cape:100,
        cin:200,
        shear:10,
        srh:20
    });

    $("wx6_reset").onclick=initialize;

    $("wx6_pause").onclick=()=>{

        A.running=!A.running;

        $("wx6_pause").textContent=
            A.running?
            "Pause atmosphere":
            "Resume atmosphere";
    };

    $("wx6_toggle").onclick=()=>{

        const b=$("wx6_body");

        b.hidden=!b.hidden;

        $("wx6_toggle").textContent=
            b.hidden?"Expand":"Minimize";
    };

    // ==============================================
    // RADAR AND PLANETARY MAP RENDERER
    // ==============================================

    const canvas=$("wx6_map");
    const ctx=canvas.getContext("2d");

    const mapCanvas=document.createElement("canvas");

    const mapCtx=mapCanvas.getContext("2d");

    function circle(x,y,r,color){

        ctx.fillStyle=color;
        ctx.beginPath();
        ctx.arc(x,y,r,0,TAU);
        ctx.fill();
    }

    function drawMap(mode){

        if(mapCanvas.width!==N||
            mapCanvas.height!==N){

            mapCanvas.width=N;
            mapCanvas.height=N;
        }

        const img=mapCtx.createImageData(N,N);

        for(let i=0;i<N*N;i++){

            let r=15,g=35,b=32;

            if(mode==="terrain"){

                if(ocean[i]){
                    r=20;g=65;b=120;
                }else{
                    const h=clamp(
                        terrain[i]/3500,0,1
                    );

                    r=55+h*160;
                    g=115+h*70;
                    b=45+h*130;
                }
            }

            if(mode==="temp"||mode==="sst"){

                const value=mode==="temp"?
                    G.temp[i]:G.sst[i];

                const t=clamp(
                    (value+25)/70,0,1
                );

                r=t*255;
                g=80+Math.sin(t*Math.PI)*130;
                b=(1-t)*255;
            }

            if(mode==="pressure"){

                const p=clamp(
                    (G.pressure[i]-950)/100,0,1
                );

                r=(1-p)*255;
                g=70;
                b=p*255;
            }

            if(mode==="moisture"){

                r=15;
                g=G.moisture[i]*200;
                b=G.moisture[i]*255;
            }

            if(mode==="vorticity"){

                const z=G.vorticity[i];

                r=z>0?clamp(z*40,20,255):20;
                g=25;
                b=z<0?clamp(-z*40,20,255):20;
            }

            if(mode==="jet"){

                const speed=clamp(
                    Math.hypot(G.u[i],G.v[i])/45,
                    0,1
                );

                r=speed*255;
                g=speed*210;
                b=80+speed*175;
            }

            if(mode==="currents"){

                const speed=clamp(
                    Math.hypot(
                        G.currentU[i],
                        G.currentV[i]
                    ),0,1
                );

                r=ocean[i]?speed*255:45;
                g=ocean[i]?100+speed*100:60;
                b=ocean[i]?190:45;
            }

            if(mode==="lift"){

                const w=clamp(G.lift[i]/4,0,1);

                r=w*240;
                g=w*210;
                b=30;
            }

            if(mode==="ir"){

                const shade=clamp(
                    G.lift[i]*85,20,255
                );

                r=g=b=shade;
            }

            if(mode==="ref"){

                const rain=G.rain[i];

                if(rain>.65){
                    r=240;g=45;b=40;
                }else if(rain>.3){
                    r=230;g=210;b=35;
                }else{
                    r=15;g=35+rain*500;b=35;
                }
            }

            if(mode==="vel"){

                const radial=G.u[i];

                r=radial>0?
                    clamp(radial*12,0,255):15;

                g=radial<0?
                    clamp(-radial*12,0,255):15;

                b=20;
            }

            if(mode==="cc"){

                r=120;g=170;b=90;
            }

            const j=i*4;

            img.data[j]=clamp(r,0,255);
            img.data[j+1]=clamp(g,0,255);
            img.data[j+2]=clamp(b,0,255);
            img.data[j+3]=255;
        }

        mapCtx.putImageData(img,0,0);

        ctx.imageSmoothingEnabled=true;

        ctx.drawImage(
            mapCanvas,0,0,265,180
        );

        // Wind and current vectors

        if(mode==="jet"||mode==="currents"){

            ctx.strokeStyle="#ffffff";
            ctx.lineWidth=.7;

            const stride=Math.max(
                1,Math.floor(N/12)
            );

            for(let y=0;y<N;y+=stride){

                for(let x=0;x<N;x+=stride){

                    const i=index(x,y);

                    const u=mode==="jet"?
                        G.u[i]:G.currentU[i]*10;

                    const v=mode==="jet"?
                        G.v[i]:G.currentV[i]*10;

                    const px=x/N*265;
                    const py=y/N*180;

                    ctx.beginPath();
                    ctx.moveTo(px,py);
                    ctx.lineTo(
                        px+u*.5,py+v*.5
                    );
                    ctx.stroke();
                }
            }
        }

        // Storm tracking overlay

        for(const p of storms){

            const x=p.x/Math.max(1,width)*265;
            const y=p.y/Math.max(1,height)*180;

            const r=clamp(
                (p.windMPH||0)/8,5,30
            );

            if(mode==="ref"){

                ctx.strokeStyle="#28b34c";
                ctx.lineWidth=12;
                ctx.beginPath();
                ctx.arc(x,y,r,.3,5.7);
                ctx.stroke();

                ctx.strokeStyle="#e5c735";
                ctx.lineWidth=7;
                ctx.beginPath();
                ctx.arc(x,y,r*.8,.5,5);
                ctx.stroke();

                circle(x,y,5,"#ef4949");
            }

            if(mode==="vel"){

                circle(x-6,y,r*.55,"#20e06a");
                circle(x+6,y,r*.55,"#ff4141");
            }

            if(mode==="cc"&&p.debris>1){

                circle(x,y,
                    clamp(p.debris/3,3,14),
                    "#824ac4"
                );
            }

            if(mode==="ir"){

                circle(x,y,r,"#e4e4e4");

                if(p.kind==="Tropical cyclone")
                    circle(x,y,r*.2,"#333333");
            }

            ctx.strokeStyle="white";
            ctx.lineWidth=1;

            ctx.beginPath();
            ctx.arc(x,y,r+4,0,TAU);
            ctx.stroke();

            ctx.fillStyle="white";
            ctx.font="9px monospace";

            ctx.fillText(
                Math.round(p.windMPH||0)+" mph",
                x+5,y-8
            );
        }
    }

    // ==============================================
    // LIVE TELEMETRY AND SIMULATED FORECAST
    // ==============================================

    setInterval(()=>{

        if(!ready())return;

        cleanStorms();

        let strongest=null;

        for(const p of storms){

            if(!strongest||
                (p.windMPH||0)>
                (strongest.windMPH||0))
                strongest=p;
        }

        const s=strongest;

        const seasonName=
            A.season<.25?"Spring":
            A.season<.5?"Summer":
            A.season<.75?"Autumn":"Winter";

        $("wx6_stats").textContent=
            "GRID: "+N+" x "+N+
            "\nCELLS: "+(N*N)+
            "\nSEASON: "+seasonName+
            "\nHOUR: "+A.hour.toFixed(1)+
            "\nSTORMS: "+storms.size+
            "\nTYPE: "+(s?.kind||"--")+
            "\nSTAGE: "+(s?.stage||"--")+
            "\nWIND: "+Math.round(s?.windMPH||0)+" mph"+
            "\nPEAK: "+Math.round(s?.peakWind||0)+" mph"+
            "\nRATING: "+(s?.rating||"--")+
            "\nSHAPE: "+(s?.shape||"--")+
            "\nWIDTH: "+(s?.widthMeters||0)+" m"+
            "\nPRESSURE: "+
                Math.round(s?.pressure||A.pressure)+" hPa"+
            "\nCAPE: "+A.cape+" J/kg"+
            "\nRH: "+humidity().toFixed(0)+"%"+
            "\nLCL: "+Math.round(lcl())+" m"+
            "\nSTP-LIKE: "+stp().toFixed(2)+
            "\nDAMAGE: "+(s?.damageCount||0)+
            "\nSURVEY PROXY: "+
                ef(s?.damageEstimate||0);

        let warning="No simulated warning";

        if(s?.kind==="Supercell"){

            if(s.windMPH>=200&&s.debris>10)
                warning="SIM: TORNADO EMERGENCY";

            else if(s.windMPH>=65)
                warning="SIM: TORNADO WARNING";

            else if(A.cape>2000)
                warning="SIM: SEVERE WEATHER WATCH";
        }

        if(s?.kind==="Tropical cyclone"&&
            s.windMPH>=74)
            warning="SIM: HURRICANE WARNING";

        if(s?.kind==="Blizzard")
            warning="SIM: BLIZZARD WARNING";

        if(s?.kind==="Flash flood")
            warning="SIM: FLASH FLOOD WARNING";

        $("wx6_warning").textContent=warning;

        $("wx6_warning").style.color=
            warning.startsWith("SIM:")?
            "#ff7777":"#a8e8b9";

        // Environmental outlook, not real forecasting

        let outlook="Mostly stable conditions";

        if(A.cape>2500&&
            A.shear>40&&A.cin<100)
            outlook="Favorable for severe supercells";

        else if(A.sst>28&&A.shear<20)
            outlook="Tropical development possible";

        else if(A.temperature<0)
            outlook="Winter precipitation possible";

        else if(A.temperature>38)
            outlook="Extreme heat possible";

        $("wx6_forecast").textContent=
            "SIMULATED OUTLOOK: "+outlook;

        if(!panel.hidden&&
            !$("wx6_body").hidden){

            drawMap($("wx6_mode").value);
        }

    },500);
}

if(document.body)dashboard();
else window.addEventListener("load",dashboard);

})();
