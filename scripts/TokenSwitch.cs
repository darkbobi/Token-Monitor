using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

class MonitorSwitch {
    const string Root="http://127.0.0.1:47683/";
    static string Request(string path, bool post) {
        var req=(HttpWebRequest)WebRequest.Create(Root+path);
        req.Proxy=null;req.AllowAutoRedirect=false;req.KeepAlive=false;
        req.Timeout=6000;req.ReadWriteTimeout=6000;
        req.Headers["X-Token-Monitor"]="local";
        if(post){req.Method="POST";req.ContentLength=0;}
        using(var res=req.GetResponse())
        using(var reader=new StreamReader(res.GetResponseStream())) {
            char[] buf=new char[64];
            return new string(buf,0,reader.ReadBlock(buf,0,buf.Length));
        }
    }
    static bool Running(){
        try{
            if(Request("health",false)!="token-monitor-v4")throw new Exception("端口被其他服务占用。");
            return true;
        }catch(WebException e){
            if(e.Status==WebExceptionStatus.ConnectFailure)return false;
            throw;
        }
    }
    static void Stop(){
        if(Request("stop",true)!="stopping")throw new Exception("监控没有确认关闭请求。");
        for(int i=0;i<30;i++){Thread.Sleep(100);if(!Running())return;}
        throw new Exception("监控仍在退出，请稍后重试。");
    }
    static int Run(bool test){
        if(Running()){Stop();return 0;}
        string dir=AppDomain.CurrentDomain.BaseDirectory;
        string node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs","node.exe");
        string script=Path.Combine(dir,"meter.cjs");
        if(!File.Exists(node)||!File.Exists(script))throw new Exception("找不到 Node.js 或监控程序。");
        var start=new ProcessStartInfo(node,"\""+script+"\""){WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true};
        start.EnvironmentVariables.Remove("CODEX_THREAD_ID");
        start.EnvironmentVariables["TOKEN_MONITOR_MANUAL"]="1";
        using(var proc=Process.Start(start)){
            for(int i=0;i<50;i++){
                Thread.Sleep(100);
                if(proc.HasExited)throw new Exception("监控服务启动失败，请检查本机端口。");
                if(!Running())continue;
                if(test)return 0;
                try{
                    string url=Root+"#desktop";
                    string edge=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Microsoft","Edge","Application","msedge.exe");
                    if(File.Exists(edge))Process.Start(edge,"--app="+url+" --window-size=920,850");
                    else Process.Start(url);
                }catch{Stop();throw;}
                return 0;
            }
        }
        throw new Exception("启动超时，请稍后重试。");
    }
    [STAThread] static int Main(string[] args){
        bool test=args.Length==1 && args[0]=="--test-toggle";
        bool owner;
        using(var gate=new Mutex(true,@"Local\TokenMonitorManualSwitch",out owner)){
            if(!owner)return 2;
            try{return Run(test);}
            catch(Exception e){if(!test)MessageBox.Show(e.Message,"Token监测",MessageBoxButtons.OK,MessageBoxIcon.Warning);return 1;}
        }
    }
}
