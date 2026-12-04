
(function () {
    const C = {
        maxWind: 350,
        wedgeWidth: 120,
        life: 3600,
        cape: 4500,
        shear: 65,
        humidity: 85,
        particles: 180,
        destruction: true
    };

    const clamp = (v,a,b) =>
        Math.max(a,Math.min(b,v));
    const rand = (a,b) => a+Math.random()*(b-a);
    const valid = (x,y) => !outOfBounds(x,y);

    const storms = new Set();

    function put(e,x,y) {
        x=Math.round(x);
        y=Math.round(y);
        if(elements[e] && valid(x,y) && isEmpty(x,y))
            createPixel(e,x,y);
    }

    function visual(name,colors,life) {
        elements[name] = {
            color:colors,
            category:"weather",
            hidden:true,
            state:"gas",
            behavior:behaviors.WALL,
            tick(p) {
                if(pixelTicks-p.start>life)
                    deletePixel(p.x,p.y);
            }
        };
    }

    visual("wv2_cloud",
        ["#252c34","#424b54","#68717a"],35);
    visual("wv2_funnel",
        ["#303538","#51585c","#797f82"],14);
    visual("wv2_vortex",
        ["#202529","#343a40"],12);
    visual("wv2_debris",
        ["#594b3c","#82715b","#423a31"],18);

    const shapes = {
        rope:[5,2],
        cone:[26,4],
        stovepipe:[23,21],
        wedge:[C.wedgeWidth/2,C.wedgeWidth*.43],
        drill_bit:[9,6],
        multi_vortex:[45,39]
    };

    const damage = {
        wood:"sawdust",
        glass:"glass_shard",
        brick:"sand",
        concrete:"gravel",
        rock:"gravel",
        wall:"gravel",
        branch:"wood",
        plant:"dead_plant",
        dirt:"dust"
    };

    const loose = new Set([
        "wood","sand","dust","dirt","gravel",
        "water","mud","sawdust","glass_shard",
        "iron","steel","ash","snow","dead_plant"
    ]);

    function ef(mph) {
        return mph<65?"Below EF0":
            mph<=85?"EF0":
            mph<=110?"EF1":
            mph<=135?"EF2":
            mph<=165?"EF3":
            mph<=200?"EF4":"EF5";
    }

    function wind(x,y,cx,mph) {
        if(!C.destruction)return;
        x=Math.round(x);
        y=Math.round(y);
        if(!valid(x,y)||isEmpty(x,y))return;

        const q=pixelMap[x][y];
        if(!q||q.element.startsWith("wv2_"))return;

        const power=clamp(mph/250,0,1);
        const b=damage[q.element];

        if(b&&elements[b]&&
            Math.random()<power*power*.8)
            changePixel(q,b);

        if(!loose.has(q.element))return;
        if(Math.random()>power)return;

        const nx=x+Math.sign(cx-x);
        const ny=y-1-Math.floor(power*3);

        if(valid(nx,ny)&&isEmpty(nx,ny))
            tryMove(q,nx,ny);
    }

    function surface(x,y) {
        for(let h=1;h<=180;h++) {
            if(!valid(x,y+h))return h-1;
            const q=pixelMap[x][y+h];
            if(q&&["dirt","grass","rock","sand",
                "stone","concrete"].includes(q.element))
                return h-1;
        }
        return 180;
    }

    function register(name,shape,maxWind,cyclone) {
        elements["wv2_"+name] = {
            color:cyclone?"#426d91":"#343d46",
            category:"weather",
            state:"gas",
            behavior:behaviors.WALL,
            temp:18,
            desc:"Advanced Weather V2: "+name,

            tick(p) {
                storms.add(p);

                const age=pixelTicks-p.start;
                if(age>C.life) {
                    storms.delete(p);
                    deletePixel(p.x,p.y);
                    return;
                }

                if(age%4!==0)return;

                const x=p.x,y=p.y;
                const atmosphere=clamp(
                    C.cape/4500*.6+
                    C.shear/65*.4,.15,1
                );

                const growth=clamp(age/240,0,1);
                const decay=clamp(
                    (C.life-age)/600,0,1
                );

                const strength=growth*decay;
                const pulse=.93+
                    Math.sin(age*.013)*.07;

                const mph=Math.round(
                    maxWind*strength*
                    atmosphere*pulse
                );

                p.windMPH=mph;
                p.rating=cyclone?
                    "Tropical cyclone":ef(mph);
                p.pressure=Math.round(
                    1013-mph*.42
                );
                p.stormName=name;

                if(cyclone) {
                    const r=(25+maxWind*.32)*strength;
                    p.stormSize=Math.round(r*2);

                    // Eye, eyewall and spiral bands
                    for(let i=0;i<C.particles;i++) {
                        const a=rand(0,Math.PI*2);
                        const d=rand(.16,1)*r;

                        if(d<r*.3||
                            Math.sin(a*4+d*.14-age*.04)>.1)
                            put("wv2_cloud",
                                x+Math.cos(a)*d,
                                y+Math.sin(a)*d*.7);
                    }

                    // Rainbands and flooding
                    for(let i=0;i<8;i++) {
                        const a=rand(0,Math.PI*2);
                        put("water",
                            x+Math.cos(a)*r*.8,
                            y+Math.sin(a)*r*.5);
                    }

                    // Simulated storm surge
                    if(mph>=74) {
                        const h=surface(x,y);
                        for(let i=0;i<5;i++)
                            put("water",
                                x+rand(-r,r),
                                y+h-rand(1,8));
                    }

                    for(let i=0;i<100;i++)
                        wind(x+rand(-r,r),
                            y+rand(-r,r),x,mph);

                } else {
                    const h=surface(x,y);
                    const len=Math.floor(h*strength);
                    const dims=shapes[shape];

                    const top=dims[0]*strength;
                    const base=dims[1]*strength;

                    p.stormSize=Math.round(base*2);

                    // Rotating supercell
                    for(let i=0;i<80;i++) {
                        const a=rand(0,Math.PI*2);
                        const r=Math.sqrt(Math.random());

                        put("wv2_cloud",
                            x+Math.cos(a)*70*r,
                            y-12+Math.sin(a)*14*r);
                    }

                    // Anvil
                    for(let i=0;i<25;i++)
                        put("wv2_cloud",
                            x+rand(-25,100),
                            y-rand(24,30));

                    // Wall cloud
                    for(let i=0;i<25;i++)
                        put("wv2_cloud",
                            x+rand(-35,35),
                            y+rand(0,6));

                    // Animated condensation funnel
                    for(let i=0;i<C.particles&&len>0;i++) {
                        const z=rand(0,len);
                        const t=z/len;
                        const w=top+(base-top)*t;
                        const bend=Math.sin(
                            z*.09-age*.04
                        )*(shape==="rope"?9:4);

                        put("wv2_funnel",
                            x+bend+rand(-w,w),
                            y+z);
                    }

                    // Suction vortices
                    if(shape==="wedge"||
                        shape==="multi_vortex") {

                        for(let v=0;v<4;v++) {
                            const a=age*.05+v*Math.PI/2;

                            for(let i=0;i<15;i++)
                                put("wv2_vortex",
                                    x+Math.cos(a)*base*.75+
                                    rand(-4,4),
                                    y+rand(len*.4,len));
                        }
                    }

                    // Debris and structural damage
                    if(strength>.65) {
                        for(let i=0;i<35;i++)
                            put("wv2_debris",
                                x+rand(-base-10,base+10),
                                y+h-rand(0,10));

                        for(let i=0;i<180;i++) {
                            const z=rand(0,h+6);
                            const w=top+(base-top)*
                                clamp(z/Math.max(1,h),0,1);

                            wind(x+rand(-w-10,w+10),
                                y+z,x,mph);
                        }
                    }

                    // Rain and hail
                    for(let i=0;i<3;i++)
                        put("water",x+rand(25,75),y+8);

                    if(Math.random()<.06)
                        put("ice",x+45,y+9);

                    if(Math.random()<.001)
                        put("lightning",x+65,y+10);
                }

                // Storm movement
                if(age%48===0&&valid(x+1,y)&&
                    isEmpty(x+1,y))
                    tryMove(p,x+1,y);
            }
        };
    }

    // 36 tornado variants
    const speeds=[75,98,123,150,185,C.maxWind];

    for(const shape of Object.keys(shapes))
        for(let i=0;i<6;i++)
            register(shape+"_ef"+i,
                shape,speeds[i],false);

    // Seven tropical cyclone variants
    const hurricanes=[
        ["tropical_depression",30],
        ["tropical_storm",55],
        ["hurricane_cat1",85],
        ["hurricane_cat2",103],
        ["hurricane_cat3",120],
        ["hurricane_cat4",145],
        ["hurricane_cat5",170]
    ];

    for(const [name,mph] of hurricanes)
        register(name,null,mph,true);

    // Tornado outbreak generator
    elements.wv2_outbreak={
        color:["#762e91","#a94cbe"],
        category:"weather",
        state:"solid",
        behavior:behaviors.WALL,
        tick(p) {
            for(let i=0;i<3;i++) {
                const names=Object.keys(shapes);
                const shape=names[
                    Math.floor(Math.random()*names.length)
                ];

                put("wv2_"+shape+"_ef"+
                    Math.floor(rand(1,6)),
                    p.x+(i-1)*80,p.y-5);
            }
            deletePixel(p.x,p.y);
        }
    };

    // Live weather dashboard
    function dashboard() {
        if(document.getElementById("wv2_panel"))return;

        const panel=document.createElement("div");
        panel.id="wv2_panel";

        panel.style.cssText=
            "position:fixed;right:8px;top:80px;"+
            "width:220px;background:#101820;"+
            "color:#a8ffbf;padding:12px;"+
            "border:1px solid #647d72;"+
            "font:12px monospace;z-index:9999;";

        panel.innerHTML=`
            <b>WEATHER ENGINE V2</b>
            <button id="wv2_hide">Hide</button>
            <div id="wv2_stats"></div>
            <canvas id="wv2_radar"
                width="210" height="150"></canvas>
            <div>CAPE</div>
            <input id="wv2_cape" type="range"
                min="0" max="6000" value="4500">
            <div>Wind shear</div>
            <input id="wv2_shear" type="range"
                min="0" max="100" value="65">
        `;

        document.body.appendChild(panel);

        document.getElementById("wv2_cape")
            .oninput=e=>C.cape=Number(e.target.value);

        document.getElementById("wv2_shear")
            .oninput=e=>C.shear=Number(e.target.value);

        document.getElementById("wv2_hide")
            .onclick=()=>{
                panel.style.display="none";
            };

        setInterval(()=>{
            let strongest=null;

            for(const p of storms) {
                if(!valid(p.x,p.y)||
                    pixelMap[p.x][p.y]!==p) {
                    storms.delete(p);
                    continue;
                }

                if(!strongest||
                    p.windMPH>strongest.windMPH)
                    strongest=p;
            }

            const s=strongest;

            document.getElementById("wv2_stats")
                .innerText=
                    "Active storms: "+storms.size+
                    "\nWind: "+(s?.windMPH||0)+" MPH"+
                    "\nRating: "+(s?.rating||"--")+
                    "\nWidth: "+(s?.stormSize||0)+" px"+
                    "\nPressure: "+(s?.pressure||1013)+" hPa"+
                    "\nCAPE: "+C.cape+" J/kg"+
                    "\nShear: "+C.shear+" kt";

            const canvas=document.getElementById(
                "wv2_radar"
            );
            const ctx=canvas.getContext("2d");

            ctx.fillStyle="#102820";
            ctx.fillRect(0,0,210,150);

            ctx.strokeStyle="#365849";
            for(let r=20;r<=65;r+=20) {
                ctx.beginPath();
                ctx.arc(105,75,r,0,Math.PI*2);
                ctx.stroke();
            }

            // Schematic storm radar
            for(const p of storms) {
                const rx=p.x/Math.max(1,width)*210;
                const ry=p.y/Math.max(1,height)*150;
                const r=clamp(
                    (p.stormSize||10)/4,5,30
                );

                ctx.strokeStyle="#32b85b";
                ctx.lineWidth=12;
                ctx.beginPath();
                ctx.arc(rx,ry,r,.4,5.6);
                ctx.stroke();

                ctx.strokeStyle="#e4c643";
                ctx.lineWidth=7;
                ctx.beginPath();
                ctx.arc(rx,ry,r*.8,.5,4.8);
                ctx.stroke();

                ctx.fillStyle="#e64242";
                ctx.beginPath();
                ctx.arc(rx,ry,5,0,Math.PI*2);
                ctx.fill();
            }
        },300);
    }

    if(document.body)dashboard();
    else window.addEventListener("load",dashboard);

})();
