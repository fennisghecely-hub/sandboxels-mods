
// EL RENO 2011 - EF5 DESTRUCTION ENGINE
(function () {

    const WIDTH = 42;
    const HEIGHT = 150;
    const LIFE = 3600;
    const POWER = 0.85;
    const PARTICLES = 220;

    function valid(x,y) {
        return !outOfBounds(x,y);
    }

    function spawn(name,x,y) {
        x = Math.round(x);
        y = Math.round(y);

        if (elements[name] &&
            valid(x,y) && isEmpty(x,y)) {
            createPixel(name,x,y);
        }
    }

    function particle(name,colors,life) {
        elements[name] = {
            color: colors,
            behavior: behaviors.WALL,
            category: "gases",
            state: "gas",
            hidden: true,
            temp: 18,

            tick: function(p) {
                if (p.born === undefined) {
                    p.born = pixelTicks;
                }

                if (pixelTicks-p.born > life) {
                    deletePixel(p.x,p.y);
                }
            }
        };
    }

    particle("ef5_cloud", [
        "#252a30","#353b42","#474d53"
    ], 45);

    particle("ef5_funnel", [
        "#303436","#45494b","#606466",
        "#777a7b"
    ], 15);

    particle("ef5_debris", [
        "#493d30","#665541","#89765e"
    ], 20);

    const damage = {
        wood: "sawdust",
        glass: "glass_shard",
        brick: "sand",
        concrete: "gravel",
        rock: "gravel",
        branch: "wood",
        plant: "dead_plant",
        wall: "gravel",
        tree_branch: "wood"
    };

    elements.el_reno_2011 = {
        color: ["#15191d","#30353a"],
        behavior: behaviors.WALL,
        category: "gases",
        state: "gas",
        temp: 18,

        desc: "Extreme wedge tornado with simulated structural destruction and ground scouring.",

        tick: function(p) {

            if (p.birth === undefined) {
                p.birth = pixelTicks;
            }

            let age = pixelTicks-p.birth;
            let x = p.x;
            let y = p.y;

            if (age > LIFE) {
                deletePixel(x,y);
                return;
            }

            if (age % 3 !== 0) return;

            let growth = Math.min(1,age/300);

            let decay = age > 2900
                ? Math.max(0,(LIFE-age)/700)
                : 1;

            let strength = growth*decay;
            let width = WIDTH*strength;

            let ground = HEIGHT;

            // Detect the bottom of the world
            for (let h=1; h<=HEIGHT; h++) {
                if (!valid(x,y+h)) {
                    ground=h-1;
                    break;
                }
            }

            let length = Math.floor(
                ground*growth
            );

            // Rotating supercell
            for (let n=0;n<65;n++) {
                let a=Math.random()*Math.PI*2;
                let r=Math.sqrt(Math.random());

                spawn(
                    "ef5_cloud",
                    x+Math.cos(a)*65*r,
                    y-12+Math.sin(a)*13*r
                );
            }

            // Anvil
            for (let n=0;n<25;n++) {
                spawn(
                    "ef5_cloud",
                    x-20+Math.random()*100,
                    y-25-Math.random()*5
                );
            }

            // Wall cloud
            for (let n=0;n<30;n++) {
                spawn(
                    "ef5_cloud",
                    x+(Math.random()-0.5)*65,
                    y+Math.random()*7
                );
            }

            // Violent wedge funnel
            for (let n=0;n<PARTICLES;n++) {

                let h=Math.random()*length;
                let t=h/Math.max(1,length);

                let w=width*(1-t*0.25);

                let bend=Math.sin(
                    h*0.09+age*0.025
                )*5;

                spawn(
                    "ef5_funnel",
                    x+bend+(Math.random()*2-1)*w,
                    y+h
                );
            }

            // Heavy debris cloud
            if (growth>0.8) {
                for (let n=0;n<45;n++) {
                    spawn(
                        "ef5_debris",
                        x+(Math.random()*2-1)*width,
                        y+ground-Math.random()*15
                    );
                }
            }

            // EXTREME DESTRUCTION
            if (growth>0.7) {

                for (let n=0;n<180;n++) {

                    let dx=Math.round(
                        (Math.random()*2-1)*width*1.5
                    );

                    let dy=Math.round(
                        Math.random()*ground
                    );

                    let nx=x+dx;
                    let ny=y+dy;

                    if (!valid(nx,ny) ||
                        isEmpty(nx,ny)) continue;

                    let q=pixelMap[nx][ny];

                    if (!q || q===p) continue;

                    if (q.element.startsWith("ef5_") ||
                        q.element==="el_reno_2011") {
                        continue;
                    }

                    // Break structures
                    let broken=damage[q.element];

                    if (broken && elements[broken] &&
                        Math.random()<POWER*strength) {
                        changePixel(q,broken);
                    }

                    // Ground scouring
                    if (q.element==="dirt" &&
                        elements.dust &&
                        Math.random()<0.25*strength) {
                        changePixel(q,"dust");
                    }

                    // Lift debris into circulation
                    const movable=[
                        "wood","sawdust","glass_shard",
                        "sand","dirt","dust","gravel",
                        "water","mud","metal_scrap",
                        "dead_plant","ash","snow",
                        "iron","steel"
                    ];

                    if (!movable.includes(q.element)) {
                        continue;
                    }

                    let inward=dx>0?-1:1;

                    let tx=nx+inward*
                        (1+Math.floor(Math.random()*3));

                    let ty=ny-
                        (1+Math.floor(Math.random()*4));

                    if (valid(tx,ty) &&
                        isEmpty(tx,ty)) {
                        tryMove(q,tx,ty);
                    }
                }
            }

            // Rain core
            for (let n=0;n<3;n++) {
                spawn(
                    "water",
                    x+35+Math.random()*50,
                    y+8
                );
            }

            // Hail
            if (Math.random()<0.05) {
                spawn("ice",x+45,y+10);
            }

            // Rare lightning
            if (Math.random()<0.0005) {
                spawn("lightning",x+60,y+8);
            }

            // Moving tornado
            if (age%24===0) {
                if (valid(x+1,y) &&
                    isEmpty(x+1,y)) {
                    tryMove(p,x+1,y);
                }
            }
        }
    };

})();
