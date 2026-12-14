#include <array>
// From app/: c++ -std=c++17 -O3 ../scripts/render-art.cpp -o /tmp/story-art && /tmp/story-art | node ../scripts/encode-art.cjs
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
using namespace std;

struct Color {
    double r,g,b;
    Color operator+(Color c) const { return {r+c.r,g+c.g,b+c.b}; }
    Color operator*(double v) const { return {r*v,g*v,b*v}; }
};
Color rgb(int v) { return {double(v>>16),double(v>>8&255),double(v&255)}; }
double sat(double t) { return clamp(t,0.,1.); }
Color mix(Color a,Color b,double t) { t=sat(t); return a*(1-t)+b*t; }
double randomAt(int x,int y) {
    unsigned n=unsigned(x)*374761393u+unsigned(y)*668265263u;
    n=(n^(n>>13))*1274126177u;
    return (n^(n>>16))/4294967296.;
}
double noise(double x,int seed) {
    int i=floor(x);
    double t=x-i;
    return randomAt(i,seed)+(randomAt(i+1,seed)-randomAt(i,seed))*t*t*(3-2*t);
}
double ridge(double x,int seed) {
    double h=0;
    for(int i=0;i<8;i++) h+=noise(x*(4<<i),seed+i)*pow(.53,i);
    return h;
}

struct Palette { Color sky,haze,sun,ink; };
Palette palettes[]={
    {rgb(0x18555a),rgb(0xffba80),rgb(0xfff3ba),rgb(0x051f25)},
    {rgb(0x392b58),rgb(0xff927b),rgb(0xffdfaa),rgb(0x15132d)},
    {rgb(0x092245),rgb(0x64c6c5),rgb(0xcafaff),rgb(0x05182e)},
    {rgb(0x994039),rgb(0xffca74),rgb(0xffefb0),rgb(0x351625)}
};
Color landscape(double x,double y,int k) {
    auto p=palettes[k];
    double sx=.69+.045*sin(k*4.), sy=.34-.04*k;
    const double horizon=.64;
    double depth=max(0.,y-horizon);
    double ripple=noise(x*32,int(y*480))-.5;
    double v=y-2*depth+ripple*sqrt(depth)*.18;
    double u=x+ripple*depth*.1;
    double d=hypot((u-sx)*1.765,v-sy);
    Color c=mix(p.sky,p.haze,v*1.7+.07*ridge(u+v*4,k));
    c=mix(c,p.sun,.56*exp(-6*d));
    if(k==2 && randomAt(int(u*1200),int(v*680))>.9994) c=p.sun;
    if(d<.114) c=p.sun;
    // The distant ridges and the near, tree-lined shore share a reflected horizon.
    for(int i=0;i<5;i++){
        int seed=16*k+i*31;
        double h=.27+i*.084+.11*sin(u*6+i+k)-.13*ridge(u,seed)+.15;
        h+=.11-.35*abs(u-.56);
        h=min(h,horizon);
        if(i==4){
            h=.636-.31*pow(abs(u-.55)*1.72,4)-.024*ridge(u,seed);
            double tree=u*185;
            h-=pow(1-abs(tree-floor(tree)-.5)*2,2)*randomAt(floor(tree),k)*(.014+.14*abs(u-.56));
        }
        if(v>=h) c=mix(p.haze,p.ink,.29+i*.175+.07*(v-h));
    }
    if(depth>0) {
        c=mix(c,p.ink,.12+depth*1.25);
        c=mix(c,p.sun,exp(-abs(x-sx)*22)*(.5+ripple)*1.7);
        c=c*(1+ripple*.2);
    }
    // Small distant gulls.
    for(int i=0;i<5;i++){
        double dx=abs(x-.41-i*.031),dy=y-.23-.04*sin(i*2.3+k);
        if(dx<.012 && abs(dy+sqrt(dx)*.09-dx*.31)<.0016) c=p.ink;
    }
    return c;
}

double ellipse(double x,double y,double cx,double cy,double a,double b){
    return hypot((x-cx)/a,(y-cy)/b);
}
Color portrait(double x,double y,int k) {
    if(k%2) x=1-x;
    auto p=palettes[k%4];
    double glow=hypot((x-.72)*.75,y-.4);
    Color c=mix(p.haze,p.sky,glow*1.8);
    if(glow<.283) c=mix(p.sun,p.haze,glow);
    double a=.49+.026*sin(k*3.);
    double head=ellipse(x,y,a,.38,.263,.238);
    // Profile from forehead through nose, lips, jaw and neck.
    double contour[][2]={{.34,.75},{.405,.747},{.48,.81},{.493,.804},{.506,.763},
        {.53,.778},{.543,.76},{.555,.77},{.575,.752},{.612,.743},{.627,.71},
        {.628,.616},{.66,.586},{.74,.62},{.82,.81},{1.,1.05}};
    double edge=0;
    for(int i=1;i<16;i++){
        auto l=contour[i-1],r=contour[i];
        if(y>=l[0] && y<r[0]) edge=l[1]+(r[1]-l[1])*(y-l[0])/(r[0]-l[0]);
    }
    double hair=ellipse(x,y,a-.053,.34,.284,.237);
    bool bun=k%3==2 && ellipse(x,y,.206,.28,.145,.114)<1;
    bool longHair=k%3==1 && ellipse(x+.019*sin(y*25),y,.293,.57,.164,.41)<1;
    bool silhouette=head<1 || hair<1+.045*noise(atan2(y-.34,x-a)*38,k) ||
        (x>.39 && x<edge) || bun || longHair || ellipse(x,y,.435,1.055,.54,.327)<1;
    if(!silhouette) return c;
    Color shade=mix(p.ink,p.sky,.16+.8*pow(x,3));
    if(y>.34 && edge>x && edge-x<.006 && x>.61) shade=mix(shade,p.haze,.7);
    // Double exposure along the shoulders.
    if(y>.56) shade=mix(shade,landscape(x,.17+(y-.56)*1.5,k%4),.68*sat((y-.56)*4));
    return shade;
}

template<class Shader>
void render(string name,int w,int h,Shader shader,double grain=8){
    printf("%s %d %d\n",name.c_str(),w,h);
    for(int j=0;j<h;j++) for(int i=0;i<w;i++){
        Color c{};
        for(double dx:{.25,.75}) for(double dy:{.25,.75})
            c=c+shader((i+dx)/w,(j+dy)/h)*.25;
        double g=(randomAt(i,j)+randomAt(j,i+23)-1)*grain;
        for(double v:{c.r,c.g,c.b}) putchar(int(clamp(v+g,0.,255.)));
    }
}
#include "camera.h"
int main(int argc,char**){
    renderCamera();
    renderCompanions();
    if(argc>1) return 0;
    for(int k=0;k<4;k++) render("landscape-"+to_string(k),1200,680,[k](double x,double y){return landscape(x,y,k);});
    for(int k=0;k<6;k++) render("cast-"+to_string(k),360,480,[k](double x,double y){return portrait(x,y,k);});
    render("paper",256,256,[](double,double){return rgb(0xf8f6ef);},6);
    render("perf",24,48,[](double x,double y){
        return rgb(hypot(max(0.,abs(x-.5)-.17),max(0.,abs(fmod(y*2,1.)-.5)-.1))<.09?0xf5edcf:0x213c31);
    },2);
}
