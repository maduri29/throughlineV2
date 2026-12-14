// Layered, bevel-lit miniature movie camera. RGB is accumulated premultiplied
// at four subpixel samples before writing straight-alpha pixels to the encoder.
struct Paint {
    Color c{};
    bool visible = false;
    void coat(Color color) { c=color; visible=true; }
    void enamel(double d, Color base, double normal, double width) {
        if(d>0) return;
        double t=sat(1+d/width);
        double light=normal*t;
        coat(mix(base*(.96+.43*light),rgb(0xfff8e8),.67*pow(sat(light+.14),5)));
    }
};
Paint camera(double x,double y) {
    Paint p;
    Color ink=rgb(0x231a56),pink=rgb(0xff507b),gold=rgb(0xffb420),cream=rgb(0xfff2c5);
    auto oval=[&](double a,double b,double w,double h,Color color,double bevel=.23){
        double u=(x-a)/w,v=(y-b)/h;
        p.enamel(hypot(u,v)-1,color,-.45*u-.88*v,bevel);
    };
    auto box=[&](double a,double b,double w,double h,double r,Color color){
        double u=abs(x-a)-w+r,v=abs(y-b)-h+r;
        double d=hypot(max(0.,u),max(0.,v))+min(max(u,v),0.)-r;
        p.enamel(d,color,u>v?(x<a?.54:-.5):(y<b?1.:-.85),min(r,17.));
    };
    // Flecks of confetti and four-point stars around the silhouette.
    for(auto s: {array<int,3>{75,115,32},{431,61,24},{554,198,27},{134,382,24},{466,402,34}}){
        double a=abs(x-s[0]),b=abs(y-s[1]);
        if(sqrt(a)+sqrt(b)<sqrt(s[2]))p.coat(s[0]%2?cream:ink);
    }
    oval(103,174,10,10,pink,1);
    oval(485,119,12,12,rgb(0x7072ff),1);
    oval(397,425,7,7,pink,1);
    box(298,390,77,26,14,ink);
    box(292,379,76,20,12,rgb(0x6960ce));
    box(463,268,33,44,9,ink);
    box(135,269,36,57,12,ink);
    box(312,275,157,105,36,rgb(0xb82358));
    box(292,263,151,103,34,pink);
    box(293,265,137,89,23,rgb(0xff7847));
    box(293,263,132,84,21,rgb(0xff9951));
    for(int j=0;j<2;j++){
        double a=224+j*151,b=114+j*4;
        oval(a+12,b+9,76,76,ink);
        oval(a,b,76,76,rgb(0x7163ef));
        oval(a,b,68,68,ink);
        oval(a,b,64,64,rgb(0x5144bb));
        for(int i=0;i<5;i++){
            double t=i*1.256637+j*.56;
            double u=a+41*cos(t),v=b+41*sin(t);
            oval(u,v+2,16,16,rgb(0xa799ff));
            oval(u,v,16,16,rgb(0x171331));
            oval(u+2,v+3,13,13,rgb(0x32275f));
        }
        oval(a,b,18,18,ink);
        oval(a-2,b-2,13,13,gold,.7);
    }
    // Focus barrel and coated glass.
    box(133,276,50,63,8,rgb(0x332660));
    for(int i=0;i<7;i++) box(106+i*9,276,3,62,3,rgb(0x58469a));
    oval(97,274,48,83,ink);
    oval(87,271,48,84,cream);
    oval(84,271,40,76,ink);
    oval(82,271,31,62,rgb(0x1287aa));
    oval(82,264,27,54,rgb(0x152554));
    oval(76,245,12,21,rgb(0x84edff),.85);
    oval(89,285,5,9,cream);
    for(int i=0;i<2;i++){
        double a=257+91*i;
        oval(a,254,12,22,ink);
        oval(a-3,246,4,6,cream);
        oval(a-12+i*24,285,17,8,pink);
    }
    if(y>277 && abs(hypot(x-302,y-269)-24)<4) p.coat(ink);
    for(int i=0;i<3;i++)box(374+i*12,322,3,10,3,rgb(0xbb3c41));
    return p;
}
void renderCamera(){
    printf("camera 1200 920 4\n");
    for(int j=0;j<920;j++)for(int i=0;i<1200;i++){
        Color sum{};
        int hits=0;
        for(double a:{.25,.75})for(double b:{.25,.75}){
            Paint p=camera((i+a)/2,(j+b)/2);
            if(p.visible){sum=sum+p.c;hits++;}
        }
        double g=(randomAt(i,j)-.5)*9;
        for(double c:{sum.r,sum.g,sum.b})putchar(int(clamp(c/max(hits,1)+g,0.,255.)));
        putchar(hits*255/4);
    }
}

// Small studio companions share the camera's lighting, face and candy colors.
Paint companion(double x,double y,int kind) {
    Paint p;
    Color plum=rgb(0x271c57), iris=rgb(0x7861ef), coral=rgb(0xff5376),
          honey=rgb(0xffb724), cream=rgb(0xfff5d6), mint=rgb(0x46dec9);
    auto disk=[&](double a,double b,double r,Color color){
        p.enamel(hypot(x-a,y-b)-r,color,(-.48*(x-a)-.88*(y-b))/r,r*.45);
    };
    auto rect=[&](double a,double b,double w,double h,double r,Color color){
        double u=abs(x-a)-w+r,v=abs(y-b)-h+r;
        p.enamel(hypot(max(0.,u),max(0.,v))+min(max(u,v),0.)-r,color,
                 u>v?(x<a?.5:-.6):(y<b?1.:-.95),min(r,10.));
    };
    auto face=[&](double a,double b){
        for(double dx:{-23.,23.}){
            rect(a+dx,b,5,9,5,plum);
            disk(a+dx-1,b-4,2,cream);
            rect(a+dx*1.37,b+12,6,3,3,coral);
        }
        if(y>b+7 && abs(hypot(x-a,y-b-5)-10)<2.6)p.coat(plum);
    };
    switch(kind){
    case 0: // notebook of ideas
        rect(100,157,23,22,12,plum);
        rect(100,130,27,23,9,honey);
        disk(100,84,62,honey);
        disk(98,80,56,rgb(0xffdf4e));
        rect(100,148,27,8,7,iris);
        rect(100,161,24,7,6,iris);
        for(double u:{45.,155.})rect(u,28,4,12,4,coral);
        face(99,84);
        break;
    case 1: // research book
        rect(105,105,70,78,15,plum);
        rect(100,102,69,75,12,cream);
        rect(99,95,70,74,12,iris);
        rect(46,95,7,74,6,plum);
        rect(112,55,35,8,5,honey);
        rect(141,166,9,22,3,coral);
        face(109,103);
        break;
    case 2: // location marker
        if(y>=83 && y<=184 && abs(x-100)<(184-y)*.74)p.coat(rgb(0xe93967));
        disk(100,81,62,coral);
        disk(100,78,48,plum);
        disk(100,78,43,cream);
        face(100,75);
        break;
    case 3: // slate
        rect(101,119,80,57,13,plum);
        rect(98,122,75,48,10,mint);
        for(double v:{y-71,y-32+.19*(x-100)}){
            if(abs(v)<12 && abs(x-100)<78)
                p.coat(fmod(x+v*.7+36,40)<20?cream:plum);
        }
        disk(29,64,12,iris);
        disk(29,64,5,honey);
        face(98,118);
        break;
    case 4: // cast
        disk(100,91,78,iris);
        disk(45,56,29,coral);
        disk(155,56,29,coral);
        disk(100,105,65,rgb(0xffb46a));
        rect(100,67,61,21,21,iris);
        disk(75,60,26,iris);
        disk(122,55,31,iris);
        face(100,110);
        break;
    case 5: // typewriter
        rect(100,69,58,52,7,cream);
        for(int i=0;i<3;i++)rect(95,34+i*13,36-i*5,3,3,plum);
        rect(100,87,83,11,8,plum);
        rect(100,130,81,47,13,coral);
        rect(100,124,79,43,13,honey);
        for(int i=0;i<9;i++)disk(40+15*i,148,6,plum);
        face(100,107);
        break;
    }
    return p;
}
void renderCompanions(){
    int k=0;
    for(auto name:{"bulb","book","pin","slate","cast","typewriter"}){
        printf("%s 400 400 4\n",name);
        for(int j=0;j<400;j++)for(int i=0;i<400;i++){
            auto p=companion(i*.5,j*.5,k);
            for(double v:{p.c.r,p.c.g,p.c.b})putchar(int(clamp(v,0.,255.)));
            putchar(p.visible?255:0);
        }
        k++;
    }
}
