
// Advanced Weather Engine V1
// Fictional Sandboxels weather physics

(function(){

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rand=(a,b)=>a+Math.random()*(b-a);
const valid=(x,y)=>!outOfBounds(x,y);

function put(e,x,y){
    x=Math.round(x);
    y=Math.round(y);
    if(elements[e]&&valid(x,y)&&isEmpty(x,y))
        createPixel(e,x,y);
}

function visual(e,color,life){
    elements[e]={
        color,
        category:'weather',
        hidden:true,
        state:'gas',
        behavior:behaviors.WALL,
        tick(p){
            if(pixelTicks-p.start>life)
                deletePixel(p.x,p.y);
        }
    };
}

visual('awe_cloud',
    ['#343b44','#505963','#68727b'],30);

visual('awe_funnel',
    ['#42484d','#62696c','#81898b'],12);

visual('awe_vortex',
    ['#252b30','#383e43'],10);

visual('awe_dust',
    ['#685744','#93816b'],16);

// Tornado shapes: top and bottom half-width
const shapes={
    rope:[5,2],
    cone:[25,4],
    stovepipe:[19,17],
    wedge:[52,43],
    multi_vortex:[38,34],
    drill_bit:[9,6]
};

// EF0 to EF5 wind speeds in MPH
const speeds=[75,98,123,150,185,225];

// Tropical cyclone wind speeds
const hurricaneSpeeds=[
    30,55,85,103,120,145,170
];

const hurricaneNames=[
    'tropical_depression',
    'tropical_storm',
    'hurricane_cat1',
    'hurricane_cat2',
    'hurricane_cat3',
    'hurricane_cat4',
    'hurricane_cat5'
];

// Structural destruction
const broken={
    wood:'sawdust',
    glass:'glass_shard',
    brick:'sand',
    concrete:'gravel',
    rock:'gravel',
    wall:'gravel',
    branch:'wood',
    plant:'dead_plant',
    dirt:'dust'
};

const loose=new Set([
    'sand','dust','dirt','gravel',
    'sawdust','glass_shard','wood',
    'water','mud','ash','snow',
    'dead_plant','seed','iron','steel'
]);

function wind(x,y,cx,power){

    x=Math.round(x);
    y=Math.round(y);

    if(!valid(x,y)||isEmpty(x,y))return;

    const q=pixelMap[x][y];

    if(!q||q.element.startsWith('awe_'))return;

    const b=broken[q.element];

    if(b&&elements[b]&&Math.random()<power*.65)
        changePixel(q,b);

    if(!loose.has(q.element)||
        Math.random()>power)return;

    const nx=x+Math.sign(cx-x);
    const ny=y-1;

    if(valid(nx,ny)&&isEmpty(nx,ny))
        tryMove(q,nx,ny);
}

// Ground detection
function ground(x,y){

    for(let h=1;h<=160;h++){

        if(!valid(x,y+h))return h-1;

        const q=pixelMap[x][y+h];

        if(q&&!q.element.startsWith('awe_')&&
            elements[q.element]?.state==='solid')
            return h-1;
    }

    return 160;
}

// Main weather engine
function register(name,mph,shape,hurricane){

    elements['awe_'+name]={

        color:hurricane?'#476c8b':'#303943',
        category:'weather',
        state:'gas',
        behavior:behaviors.WALL,

        desc:`Simulated wind: ${mph} mph.
        ${hurricane?
        'Tropical cyclone, top-down cloud view.':
        'Tornado, side view.'}
        Fictional game damage.`,

        properties:{
            windMPH:mph,
            stormSize:0
        },

        tick(p){

            const age=pixelTicks-p.start;

            if(age>3000){
                deletePixel(p.x,p.y);
                return;
            }

            if(age%4)return;

            const x=p.x;
            const y=p.y;

            // Intensification and dissipation
            let g=Math.min(1,age/240)*
                clamp((3000-age)/500,0,1);

            let power=clamp(mph/225,0,1)*g;
            let speed=mph*g;

            p.windMPH=Math.round(speed);

            // HURRICANE ENGINE
            if(hurricane){

                const r=(20+mph*.28)*g;

                p.stormSize=Math.round(r*2);

                // Spiral rainbands and eye
                for(let i=0;i<170;i++){

                    const a=rand(0,Math.PI*2);
                    const d=rand(.18,1)*r;

                    const spiral=
                        a+d*.13-age*.035;

                    if(Math.sin(spiral*3)>0||
                        d<r*.33){

                        put(
                            'awe_cloud',
                            x+Math.cos(a)*d,
                            y+Math.sin(a)*d*.7
                        );
                    }
                }

                // Hurricane rainfall
                for(let i=0;i<8;i++){

                    const a=rand(0,Math.PI*2);

                    put(
                        'water',
                        x+Math.cos(a)*r*.7,
                        y+Math.sin(a)*r*.5
                    );
                }

                // Hurricane destruction
                for(let i=0;i<70;i++){

                    wind(
                        x+rand(-r,r),
                        y+rand(-r,r),
                        x,power
                    );
                }
            }

            // TORNADO ENGINE
            else{

                const h=ground(x,y);
                const len=Math.floor(h*g);
                const dims=shapes[shape];

                const top=dims[0]*g;
                const base=dims[1]*g;

                p.stormSize=Math.round(base*2);

                // Supercell and mesocyclone
                for(let i=0;i<85;i++){

                    const a=rand(0,Math.PI*2);
                    const r=Math.sqrt(Math.random());

                    put(
                        'awe_cloud',
                        x+Math.cos(a)*60*r,
                        y-9+Math.sin(a)*12*r
                    );
                }

                // Anvil cloud
                for(let i=0;i<24;i++){

                    put(
                        'awe_cloud',
                        x+rand(-15,75),
                        y-rand(18,24)
                    );
                }

                // Condensation funnel
                for(let i=0;i<230&&len>0;i++){

                    const z=rand(0,len);
                    const t=z/len;
                    const w=top+(base-top)*t;

                    const bend=Math.sin(
                        z*.1-age*.04
                    )*(shape==='rope'?7:3);

                    put(
                        'awe_funnel',
                        x+bend+rand(-w,w),
                        y+z
                    );
                }

                // Multiple suction vortices
                if(shape==='multi_vortex'||
                    shape==='wedge'){

                    for(let v=0;v<3;v++){

                        for(let i=0;i<12;i++){

                            const z=rand(len*.4,len);

                            put(
                                'awe_vortex',
                                x+Math.cos(
                                    age*.05+v*2.094
                                )*base*.7+rand(-3,3),
                                y+z
                            );
                        }
                    }
                }

                // Debris and destruction
                if(g>.8){

                    for(let i=0;i<25;i++){

                        put(
                            'awe_dust',
                            x+rand(-base-8,base+8),
                            y+h-rand(0,6)
                        );
                    }

                    for(let i=0;i<100;i++){

                        const z=rand(0,h+5);

                        const w=top+(base-top)*
                            clamp(
                                z/Math.max(1,h),0,1
                            );

                        wind(
                            x+rand(-w-8,w+8),
                            y+z,
                            x,power
                        );
                    }
                }

                // Rain and hail
                for(let i=0;i<2;i++){

                    put(
                        'water',
                        x+rand(25,60),
                        y+6
                    );
                }

                if(Math.random()<.05)
                    put('ice',x+35,y+8);
            }

            // Storm movement
            if(age%80===0&&
                valid(x+1,y)&&
                isEmpty(x+1,y)){

                tryMove(p,x+1,y);
            }
        }
    };
}

// Register all 36 tornado variants
for(const shape of Object.keys(shapes)){

    for(let ef=0;ef<6;ef++){

        register(
            shape+'_ef'+ef,
            speeds[ef],
            shape,
            false
        );
    }
}

// Register all seven tropical cyclones
for(let i=0;i<hurricaneNames.length;i++){

    register(
        hurricaneNames[i],
        hurricaneSpeeds[i],
        null,
        true
    );
}

})();
