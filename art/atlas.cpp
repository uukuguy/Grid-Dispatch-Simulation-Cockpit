// Offline artwork for the fictional interconnection. No real-world coordinates or telemetry.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <random>
#include <vector>
using namespace std;
constexpr int S=2, W=1560*S, H=1040*S, N=W*H;
struct RGB {
  double r,g,b;
  RGB operator+(RGB v)const{return {r+v.r,g+v.g,b+v.b};}
  RGB operator*(double k)const{return {r*k,g*k,b*k};}
};
struct XY {double x,y;};
constexpr int hubCount=8;
array<XY,hubCount> hubs;
mt19937 rng(4328);
double random01(){return double(rng())/rng.max();}
double bell(){return random01()+random01()+random01()-1.5;}
double sq(double x){return x*x;}
double sat(double a){return clamp(a,0.,1.);}
double curve(double a){return a*a*(3-2*a);}
double hash2(int x,int y){
  uint32_t h=uint32_t(x)*13194613u+uint32_t(y)*5667023u;
  h = (h ^ (h>>13))*0x85ebca6bu;
  h = (h ^ (h>>16))*0x27d4eb2du;
  return ((h ^ (h>>13)) & 0xffffffu) / 8388608.0-1.;
}
double noise(double x,double y){
  int i=floor(x),j=floor(y);
  double a=curve(x-i),b=curve(y-j);
  return (1-a)*((1-b)*hash2(i,j)+b*hash2(i,j+1))+a*((1-b)*hash2(i+1,j)+b*hash2(i+1,j+1));
}
double fbm(double x,double y,int octaves=6, bool ridge=false){
  double val=0., a=.60,weight=1.;
  for(int i=0;i<octaves;i++){
    double n=noise(x,y);
    if(ridge){
      n=sq(1-abs(n))*weight;
      weight=sat(2.4*n+.08);
    }
    val+=n*a;
    double u=x;
    x=1.63*x+1.29*y+17;
    y=-1.29*u+1.63*y+36;
    a*=.53;
  }
  return val;
}
double hill(double x,double y,double a,double b,double r,double h){
  return exp(-sq((x-a)/r)-sq((y-b)/h));
}
vector<float> coast(N),terrain(N),border(N),light(N),water(N);
vector<int> zone(N);
int indexAt(double x,double y){return clamp((int)((y+160)*S),0,H-1)*W+clamp((int)((x+180)*S),0,W-1);}
// Fictional lowland coast. Each point is an eastward extent in 40-unit bands.
// All coordinates are arbitrary illustration units, independent of real boundaries.
double east(double y){
  static const double extent[]={1215,1190,1110,1080,1168,1190,1147,1112,1004,996,
     952,941,909,791,749,699,653,604,618,706,864,1019};
  double q=clamp(y/40.,0.,20.999);
  int k=int(q);
  return extent[k]+curve(q-k)*(extent[k+1]-extent[k]);
}
double chain(double x,double y,double a,double b,double length,double width,double m){
  return exp(-sq((x-a)/length)-sq(((y-b)-m*(x-a))/width));
}
void elevation(int i,double x,double y){
  double m=fbm(x/141+11,y/118-7,7), u=fbm(x/75,y/100+16,7);
  double p=x+m*38, q=y+u*49;
  // A regional window, never a national outline. Land continues past the
  // north, west and south crop. The broad shelf curves around a single
  // inhabited island, separated from the southern cape by a clear strait.
  double c=(east(q)-p)/162.;
  c-=.93*hill(p,q,971,342,145,25)+.57*hill(p,q,895,469,128,27)
       +.52*hill(p,q,724,547,95,22)+.50*hill(p,q,605,677,88,30);
  c+=.161*fbm(x/44,y/44,6)+.075*u;
  // Overlap lobes with a smooth union. Edge detail varies at a lower
  // frequency here to keep the island identifiable at small map scales.
  double ix=x+21*m, iy=y+22*u;
  auto landform=[&](double cx,double cy,double w,double h,double tilt){
    double dx=ix-cx, dy=iy-cy-tilt*dx;
    return (1.-sq(dx/w)-sq(dy/h))*.39;
  };
  auto join=[](double a,double b) {
    return max(a,b)+sq(max(0.,.32-abs(a-b)))/1.28;
  };
  double island=join(landform(901,608,125,64,-.25),landform(972,573,90,69,-.61));
  island-=.28*hill(ix,iy,946,659,34,37);
  island+=.065*fbm(x/39,y/32,5);
  island=join(island,landform(986,617,67,41,.09));
  c=max(c,island);
  double d1=1e8,d2=d1;
  for(int j=0;j<hubCount;j++){
    auto h=hubs[j];
    double d=sq(p-h.x)+sq(q-h.y);
    if(d<d1){d2=d1;d1=d;zone[i]=j;}
    else d2=min(d,d2);
    c=join(c,.41-(sq((p-h.x)/103)+sq((q-h.y)/70))+.11*m);
  }
  border[i]=sqrt(d2)-sqrt(d1);
  coast[i]=c;
  if(c<=0) return;
  // Three elevation steps from snowy western highlands through the central
  // mountains to the eastern alluvial plain. Arid basin in the northwest.
  double west=curve(sat((478.-p-.00175*sq(q-349.))/240.));
  double mid=curve(sat((806.-p-.0013*sq(q-304.))/248.));
  double basin=hill(p,q,219,181,155,65)+hill(p,q,472,394,94,67);
  double band=chain(p,q,166,454,285,31,.18)+.72*chain(p,q,194,255,210,27,.135)
        +.68*chain(p,q,165,95,272,29,-.15)+.78*chain(p,q,339,325,134,45,-.46)
        +.62*chain(p,q,498,341,168,25,-.012)+.74*chain(q,p,437,375,117,45,.23)
        +.45*chain(q,p,211,688,122,30,-.44)+.4*chain(q,p,119,964,184,44,-.62)
        +.48*chain(p,q,191,692,336,49,-.08)+.42*chain(p,q,788,-8,348,38,.16)
        +.61*chain(p,q,606,551,207,35,-.16)+.36*chain(q,p,503,819,89,17,-.45)
        +.75*chain(p,q,927,590,102,28,-.52);
  double ridge=fbm(x/59+.36*u,(y-.11*x)/34+.44*m,7,true);
  double height=(.085+.21*mid+.38*west+.055*m+.06*u)*(1.-.56*basin);
  double rugged=(.032+.245*mid+.08*west+1.14*band)*max(.18,1.-.86*basin);
  terrain[i]=curve(sat(c*4.4))*max(.006,height+(.91*ridge-.30)*rugged+.14*band);
}
// Waterways follow a spline with locally meandering banks. Carve channels and
// broad valleys before hill shading, so the water sits below adjacent terrain.
void river(vector<XY> knots,double start,double end){
  int last=int(knots.size())-1;
  for(int j=0;j<last;j++){
    auto a=knots[max(0,j-1)],b=knots[j],c=knots[j+1],d=knots[min(last,j+2)];
    double length=hypot(b.x-c.x,b.y-c.y);
    for(double k=0;k<length;k+=.26){
      double t=k/length;
      auto spline=[&](double w,double x,double y,double z){
        return x+.5*t*((y-w)+t*(2*w-5*x+4*y-z+t*(3*x-3*y+z-w)));
      };
      double x=spline(a.x,b.x,c.x,d.x), y=spline(a.y,b.y,c.y,d.y);
      double s=(j+t)/last, r=(start+(end-start)*s)*(.78+.38*noise(x/17,y/12));
      double ix=(x+180+fbm(x/11.5,y/11.5,4)*4)*S,iy=(y+160+fbm(x/13-16,y/13,4)*5)*S;
      int rad=int(ceil((r*2+3)*S));
      for(int v=max(0,int(iy)-rad);v<min(H,int(iy)+rad+1);v++)
        for(int u=max(0,int(ix)-rad);u<min(W,int(ix)+rad+1);u++){
          int i=v*W+u;
          double dist=hypot(v-iy,u-ix)/S;
          water[i]=max(double(water[i]),sat((r+.52-dist)*1.7));
          if(coast[i]>0)terrain[i]=min(double(terrain[i]),.66*(1.-s)+.04+(1.-exp(-sq(dist/(r+2)))));
        }
    }
  }
}
void hydrography(){
  river({{127,334},{211,348},{271,399},{313,388},{353,449},{406,419},{422,397},{519,415},{575,388},
     {644,411},{706,401},{727,424},{765,408},{799,372},{849,390},{932,381},{978,370}},.25,2.3);
  river({{210,270},{288,279},{329,249},{416,273},{432,186},{476,141},{550,147},{567,190},
      {556,235},{571,278},{626,285},{650,310},{734,306},{824,279},{871,262},{951,268},{1012,302},{1054,344}},.16,1.68);
  river({{157,234},{210,305},{265,333},{274,379},{313,388}},.19,.96);
  river({{372,270},{400,319},{429,347},{422,397}},.18,.95);
  river({{441,303},{484,331},{491,354},{519,415}},.25,.85);
  river({{493,534},{547,522},{566,558},{598,559},{617,580},{664,593},{670,644}},.37,1.92);
  river({{552,332},{599,339},{639,373},{644,411}},.2,.87);
  river({{723,501},{704,470},{722,445},{727,424}},.25,1.21);
  river({{962,36},{1046,76},{1077,60},{1146,98},{1230,86}},.22,1.66);
}
void dot(double x, double y, double r, double power) {
  int ix=(x+180)*S,iy=(y+160)*S,b=int(ceil(2*r*S));
  for(int v=max(iy-b,0);v<=min(iy+b,H-1);v++)
    for(int u=max(ix-b,0);u<=min(ix+b,W-1);u++)
      if(coast[v*W+u]>0 && water[v*W+u]<.2) light[v*W+u]+=power*exp(-(sq(v-iy)+sq(u-ix))/sq(r*S));
}
void avenue(XY a, XY b, double strength){
  double dx=b.x-a.x,dy=b.y-a.y, len=hypot(dx,dy),seed=random01()*523.;
  for(double t=0;t<len;t+=.26+random01()*1.25){
    double s=t/len;
    double w=sin(3.14159*s)*(noise(t*.016,seed)*.10*len+noise(t*.12,seed+42)*1.55);
    double x=a.x+s*dx-w*dy/len,y=a.y+s*dy+w*dx/len;
    dot(x,y,.36+random01()*.48,strength*(.3+random01()));
    if(random01()<.13)dot(x,y,2.6,strength*.14);
  }
}
void settlement(XY a, double size) {
  int n=int(size*size*.9);
  dot(a.x,a.y,size*.57,.35);
  for(int k=0;k<n;k++){
    double r=random01()*size;
    double x=a.x+r*bell(),y=a.y+.77*r*bell();
    double power=.45+pow(random01(),3.)*3.;
    dot(x,y,.29+.72*random01(),power);
    if(random01()<.13)dot(x,y,2.7,.22*power);
  }
}
void cities(){
  for(int i=0;i<hubCount;i++){
    XY h=hubs[i];
    vector<XY> towns{h};
    for(int n=0;n<(i==6?6:i==1?11:19);n++){
      XY p{h.x+bell()*192,h.y+bell()*154};
      if(coast[indexAt(p.x,p.y)]<.03)continue;
      XY closest=h;
      double d=1e8;
      for(auto q:towns){
        double dist=hypot(q.x-p.x,q.y-p.y);
        if(dist<d)d=dist,closest=q;
      }
      if(d<10)continue;
      towns.push_back(p);
      avenue(p,closest,.25+random01()*.45);
      settlement(p,n<4?15:4+random01()*9);
      if(n<7)avenue(h,p,.8);
    }
    for(int j=0;j<8;j++){
      XY satellite{h.x+bell()*79,h.y+bell()*55};
      settlement(satellite,14+random01()*18);
      avenue(h,satellite,1.8);
    }
    settlement(h,i==6?27:i==3?67:48);
  }
  settlement({842,614},23);
  settlement({1009,563},16);
  avenue({842,614},{909,625},.65);
  avenue({909,625},{1009,563},.36);
}
RGB render(int i,double x,double y){
  double c=coast[i], grain=hash2(i%W,i/W);
  double gx=abs(remainder(x+sq((y-365)/125)*.006*(x-600),66));
  double gy=abs(remainder(y-sq((x-618)/152),57));
  double glint=sat(.88-min(gx,gy))+.27*sat(1.6-max(gx,gy));
  if(c<0){
    double shelf=exp(3.5*c);
    double stripe=sat(1.-abs(remainder(c+.025,.083))/.006)*shelf;
    return RGB{4,17,33}+RGB{5,26,43}*(shelf+.16*fbm(x/49,y/43,3)+grain*.044)+
       RGB{20,82,115}*(.78*exp(c*31)+.2*stripe+.131*glint);
  }
  auto alt=[&](int x,int y){return terrain[clamp(i+x+W*y,0,N-1)];};
  double dx=(alt(1,0)-alt(-1,0))*8.5+(alt(4,0)-alt(-4,0))*2.8;
  double dy=(alt(0,1)-alt(0,-1))*8.5+(alt(0,4)-alt(0,-4))*2.8;
  double z=terrain[i];
  double diffuse=sat((dx*.48+dy*.69+.54)/sqrt(1.+dx*dx+dy*dy));
  double shadow=0.;
  for(int step:{2,5,10,20,36,72}){
    double h=alt(-step*2/3,-step);
    shadow=max(shadow,sat((h-z)*31/step-.34));
  }
  double snow=curve(sat((z-.756+grain*.016)*4.2));
  double rock=curve(sat((z-.31)*2.42));
  double arid=hill(x,y,202,152,264,111);
  double flat=curve(sat((.24-z)*5));
  RGB low={20,73,83}, forest={20,66,66}, stone={74,83,97}, ice={148,181,212}, sand={128,109,83};
  RGB paint=forest*(1.-flat)+low*flat;
  paint=paint*(1.-rock)+stone*rock;
  paint=paint*(1.-arid*.75)+sand*(arid*.75);
  paint=paint*(1.-snow)+ice*snow;
  double shade=(.31+.93*diffuse)*(1.-.46*shadow);
  double zoneShade=1.+.035*((zone[i]*5%7)-3);
  RGB field=paint*(shade*zoneShade)+RGB{4,15,28}*(1.32-diffuse)+RGB{1,1,1}*(grain*2.);
  double edge=border[i];
  double contour=sat(1.-abs(remainder(z,.12))/.003);
  field=field+RGB{75,165,204}*(.45*exp(-edge*.9)+.07*exp(-edge*.12)+.43*exp(-32*c)
                          +.044*glint+.04*contour);
  field=field*(1.-water[i])+RGB{46,130,166}*water[i];
  double warm=1.03*(1.-exp(-.49*light[i]));
  // Ease the relief into a subdued outer margin underneath the instruments.
  double face=1.-.44*curve(sat((abs(y-340)-224)/237.))-.20*curve(sat((abs(x-590)-428)/230.));
  return (field+RGB{172,94,23}*warm+RGB{10,61,68}*sat((warm-1.)*2.4))*face;
}
int main(){
  for(auto &h:hubs)if(scanf("%lf%lf",&h.x,&h.y)!=2)return 1;
  for(int i=0;i<N;i++)elevation(i,double(i%W)/S-180,double(i/W)/S-160);
  hydrography();
  cities();
  printf("P6\n%d %d\n255\n",W,H);
  for(int i=0;i<N;i++){
    RGB c=render(i,double(i%W)/S-180,double(i/W)/S-160);
    for(double v:{c.r,c.g,c.b})putchar(int(clamp(v,0.,255.)));
  }
}
