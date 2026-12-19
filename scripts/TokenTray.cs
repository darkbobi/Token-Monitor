using System;
using System.IO;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Threading;
class TokenTray {
 const string Origin="http://127.0.0.1:47683/";
 static NotifyIcon tray;
 static bool notify=true, tried=false;
 static int ticks;
 static string thread="";
 static Dictionary<int,long> alerted=new Dictionary<int,long>();
 public class WindowInfo{public int minutes{get;set;} public double pct{get;set;}public long reset{get;set;}}
 public class Data {public WindowInfo[] windows{get;set;} public string thread{get;set;} public long at{get;set;}}
 static string Fetch(string resource){
   var r=(HttpWebRequest)WebRequest.Create(Origin+resource); r.Proxy=null;r.AllowAutoRedirect=false;r.Timeout=3000;r.ReadWriteTimeout=3000;
   r.Headers.Add("X-Token-Monitor","local");
   using(var resp=r.GetResponse())using(var rd=new StreamReader(resp.GetResponseStream()))return rd.ReadToEnd();
 }
 static bool Ready(){try{return Fetch("health")=="token-monitor-v4";}catch{return false;}}
 static bool Ensure(){
  if(Ready())return true;
  string dir=AppDomain.CurrentDomain.BaseDirectory;
  string node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
  if(!File.Exists(node)||!File.Exists(Path.Combine(dir,"open.cjs")))return false;
  var p=Process.Start(new ProcessStartInfo(node,"\""+Path.Combine(dir,"open.cjs")+"\""){WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true});
  return p.WaitForExit(8000)&&p.ExitCode==0&&Ready();
 }
 static void Open(){
  if(!Ensure()){MessageBox.Show("请在 Codex 输入 $token-monitor 启动服务。","Token 监控");return;}
  string url=Origin+(thread.Length==20?"#"+thread:"");
  string browser=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Microsoft","Edge","Application","msedge.exe");
  if(File.Exists(browser))Process.Start(browser,"--app="+url+" --window-size=860,850");else Process.Start(url);
 }
 static void Refresh(){
  try{
   if(!Ready()&&!tried){tried=true;Ensure();}
   if(!Ready())throw new IOException();
   var info=new JavaScriptSerializer().Deserialize<Data>(Fetch("tray"));
   if(info.thread!=null&&System.Text.RegularExpressions.Regex.IsMatch(info.thread,"^[a-f0-9]{20}$"))thread=info.thread;
   long now=(DateTime.UtcNow.Ticks-621355968000000000L)/10000;
   string msg="Token 监控";
   foreach(var w in info.windows){
    string label=w.minutes==300?"5h":w.minutes==10080?"周":w.minutes+"m";
    bool valid=w.reset>now;
    msg+=" · "+label+" "+(valid?w.pct+"%":"待更新");
    long last;
    if(valid&&notify&&w.pct<=10&&now-info.at<=600000&&(!alerted.TryGetValue(w.minutes,out last)||last!=w.reset)){
      alerted[w.minutes]=w.reset;tray.ShowBalloonTip(6000,"Codex 额度提醒",label+" 剩余 "+w.pct+"%",ToolTipIcon.Warning);
    }
   }
   if(info.windows.Length==0)msg+=" · 暂无数据";
   else msg+=" · "+new DateTime(info.at*10000+621355968000000000L,DateTimeKind.Utc).ToLocalTime().ToString("HH:mm");
   tray.Text=msg.Substring(0,Math.Min(msg.Length,63));ticks=0;tried=false;
  }catch{tray.Text="Token 监控 · 未连接，双击重试";if(++ticks>=4)tried=false;}
 }
 [STAThread] static int Main(string[] args){
  if(args.Length>0&&args[0]=="--check"){return Ready()&&new JavaScriptSerializer().Deserialize<Data>(Fetch("tray")).windows!=null?0:1;}
  bool owner;
  using(var mutex=new Mutex(true,"Local\\CodexTokenMonitorTray2",out owner)){
   if(!owner){Open();return 0;}
   Application.EnableVisualStyles();
   using(var icon=new NotifyIcon())using(var clock=new System.Windows.Forms.Timer())using(var menu=new ContextMenuStrip()){
    tray=icon;
    using(var bmp=new Bitmap(32,32))using(var g=Graphics.FromImage(bmp))using(var pen=new Pen(Color.White,3)){
     g.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
     g.FillEllipse(Brushes.Teal,0,0,32,32);
     g.DrawLines(pen,new Point[]{new Point(4,17),new Point(10,17),new Point(13,8),new Point(18,24),new Point(22,14),new Point(28,14)});
     tray.Icon=Icon.FromHandle(bmp.GetHicon());
    }
    menu.Items.Add("打开独立面板",null,delegate{Open();});
    menu.Items.Add("刷新额度",null,delegate{Refresh();});
    var item=new ToolStripMenuItem("剩余 10% 时提醒"){Checked=true,CheckOnClick=true};
    item.CheckedChanged+=delegate{notify=item.Checked;};menu.Items.Add(item);
    menu.Items.Add("退出托盘",null,delegate{Application.Exit();});
    tray.ContextMenuStrip=menu;tray.DoubleClick+=delegate{Open();};tray.Visible=true;
    Refresh();clock.Interval=60000;clock.Tick+=delegate{Refresh();};clock.Start();
    Application.Run();tray.Visible=false;
   }
  } return 0;
 }
}
