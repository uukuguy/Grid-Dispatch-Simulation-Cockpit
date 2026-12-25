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
vector<float> coast(N),terrain(N),border(N),light(N);
vector<int> zone(N);
int indexAt(double x,double y){return clamp((int)((y+160)*S),0,H-1)*W+clamp((int)((x+180)*S),0,W-1);}
void elevation(int i,double x,double y){
  double m=fbm(x/119+12,y/92-7,7), u=fbm(x/63,y/93+15,7);
  double p=x+m*65, q=y+u*63;
  double c=1.-sq((p-597)/541)-sq((q-369)/297)
      +.24*fbm(x/36,y/34,6)+.20*m+.12*u
      -.66*hill(x,y,971,558,130,64)
      -.53*hill(x,y,900,62,128,56)
      -.41*hill(x,y,208,596,122,87)
      -.45*hill(x,y,100,71,154,68)
      +.48*hill(x,y,1075,183,76,73)
      +.61*hill(x,y,873,650,52,69)
      +.32*hill(x,y,398,690,89,65);
  double d1=1e8,d2=d1;
  for(int j=0;j<hubCount;j++){
    auto h=hubs[j];
    double d=sq(p-h.x)+sq(q-h.y);
    if(d<d1){d2=d1;d1=d;zone[i]=j;}
    else d2=min(d,d2);
    c=max(c,.40-(sq((x-h.x)/115)+sq((y-h.y)/75))+.11*m);
  }
  border[i]=sqrt(d2)-sqrt(d1);
  coast[i]=c;
  if(c<=0) return;
  double mt=hill(p,q,147,336,294,156)+.73*hill(p,q,350,171,253,100)
        +.58*hill(p,q,744,171,173,168)+.74*hill(p,q,489,590,232,74)
        +.55*hill(p,q,579,390,137,124);
  double h=fbm(x/46+.41*u,y/31+.51*m,7,true);
  double tall=.24+mt*(1.-.65*exp(-d1/9700))+.35*m;
  terrain[i]=sat(c*7)*(max(.1,tall)*h+0.14*fbm(x/25,y/25,5));
}
void dot(double x, double y, double r, double power) {
  int ix=(x+180)*S,iy=(y+160)*S,b=int(ceil(2*r*S));
  for(int v=max(iy-b,0);v<=min(iy+b,H-1);v++)
    for(int u=max(ix-b,0);u<=min(ix+b,W-1);u++)
      if(coast[v*W+u]>0) light[v*W+u]+=power*exp(-(sq(v-iy)+sq(u-ix))/sq(r*S));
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
    for(int n=0;n<32;n++){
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
      avenue(p,closest,.45+random01()*.54);
      settlement(p,n<4?15:4+random01()*9);
      if(n<7)avenue(h,p,.8);
    }
    for(int j=0;j<8;j++){
      XY satellite{h.x+bell()*79,h.y+bell()*55};
      settlement(satellite,14+random01()*18);
      avenue(h,satellite,1.8);
    }
    settlement(h,i==6?33:i==3?72:51);
  }
}
RGB render(int i,double x,double y){
  double c=coast[i], grain=hash2(i%W,i/W);
  double gx=abs(remainder(x+sq((y-365)/125)*.006*(x-600),66));
  double gy=abs(remainder(y-sq((x-618)/152),57));
  if(c<0){
    double shelf=exp(5*c);
    double stripe=sat(1.-abs(remainder(c+.014,.05))/.004)*shelf;
    double glint=sat(1.1-min(gx,gy))+.23*sat(1.6-max(gx,gy));
    return RGB{4,16,32}+RGB{9,28,43}*(shelf+.16*fbm(x/49,y/43,3)+grain*.037)+
       RGB{20,69,98}*(exp(c*44)+.23*stripe+.12*glint);
  }
  double dx=(terrain[max(0,i-1)]-terrain[min(N-1,i+1)])*5.4,dy=(terrain[max(0,i-W)]-terrain[min(N-1,i+W)])*5.4;
  double z=terrain[i];
  double diffuse=sat((-dx*.49-dy*.68+.53)/sqrt(1.+dx*dx+dy*dy));
  const RGB palette[]={{.65,.99,1.1},{.63,.92,1.18},{.75,1.08,1.12},{.83,.93,1.19},
    {.64,1.06,.99},{.65,.87,1.14},{.86,.98,1.07},{.71,.91,1.18}};
  auto p=palette[zone[i]];
  double snow=curve(sat((z-.53)*1.7));
  double slope=diffuse*(.7+z*.41);
  double haze=grain*1.5;
  RGB rock={14+34*slope+snow*80*diffuse+haze,35+58*slope+snow*76*diffuse+haze,57+66*slope+snow*67*diffuse+haze};
  RGB field={rock.r*p.r,rock.g*p.g,rock.b*p.b};
  double edge=border[i];
  field=field+RGB{75,165,204}*(.57*exp(-edge*.83)+.13*exp(-edge*.13)+.51*exp(-32*c));
  double warm=1.28*(1.-exp(-.62*light[i]));
  return field+RGB{181,99,24}*warm+RGB{10,61,68}*sat((warm-1.)*2.4);
}
int main(){
  for(auto &h:hubs)if(scanf("%lf%lf",&h.x,&h.y)!=2)return 1;
  for(int i=0;i<N;i++)elevation(i,double(i%W)/S-180,double(i/W)/S-160);
  cities();
  printf("P6\n%d %d\n255\n",W,H);
  for(int i=0;i<N;i++){
    RGB c=render(i,double(i%W)/S-180,double(i/W)/S-160);
    for(double v:{c.r,c.g,c.b})putchar(int(clamp(v,0.,255.)));
  }
}
