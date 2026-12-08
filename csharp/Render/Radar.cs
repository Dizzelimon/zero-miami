using System.Numerics;
namespace ZeroMiami;
public sealed partial class Scene
{
    const int RadarSize=62;
    void Radar(V state,V viewer,int layer){
        int left=View.Width-RadarSize-5,top=View.Height-RadarSize-5;
        void Dot(float x,float y,int color,int radius){
            int px=left+(int)(x*RadarSize/(terrain.Width*terrain.Tile)),py=top+(int)(y*RadarSize/(terrain.Height*terrain.Tile));
            for(int j=-radius;j<=radius;j++)for(int i=-radius;i<=radius;i++)
                if(Math.Abs(i)+Math.Abs(j)<=radius&&(uint)(px+i)<View.Width&&(uint)(py+j)<View.Height)View.Color[(py+j)*View.Width+px+i]=color;
        }
        for(int y=0;y<RadarSize;y++)for(int x=0;x<RadarSize;x++){
            int idx=(top+y)*View.Width+left+x;char k=terrain.Cell(x*terrain.Width/RadarSize,y*terrain.Height/RadarSize,layer);
            int color=x==0||y==0||x==RadarSize-1||y==RadarSize-1?0x989d99:k switch{'#'=>0x242b31,'S'=>0xbb995c,_=>0x626963};
            View.Color[idx]=Ink.Mix(View.Color[idx],color,.89f);
        }
        foreach(var p in state["map"]["sites"])if(p["layer"]==layer)Dot(p["x"].Float,p["y"].Float,0xf5ae63,2);
        foreach(var a in state["actors"]){
            if(!a["alive"].Truth||a["layer"]!=layer)continue;
            if(a["team"]!=viewer["team"]&&a["radarRevealTimer"]<=0)continue;
            Dot(a["x"].Float,a["y"].Float,a==viewer?0xffffff:a["team"]==viewer["team"]?0x72d7c7:0xf6725d,a==viewer?2:1);
        }
    }

    (Vector2 position,float radius,float strength)[] Emitters(V state,int layer){
        var lights=new List<(Vector2,float,float)>();
        foreach(var a in state["actors"]){
            if(a["layer"]!=layer||a["recoilKick"]<=.12)continue;
            var facing=new Vector2(MathF.Cos(a["angle"].Float),MathF.Sin(a["angle"].Float));
            lights.Add((new Vector2(a["x"].Float,a["y"].Float)+facing*12,32,Math.Clamp(a["recoilKick"].Float*.27f,0,.5f)));
        }
        foreach(var f in state["fires"])if(f["layer"]==layer)lights.Add((new(f["x"].Float,f["y"].Float),42,.28f));
        return lights.ToArray();
    }
}
