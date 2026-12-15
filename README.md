# DawnCue · 破晓提示

DawnCue 是为水月雨破晓二式（MOONDROP DAWN PRO 2）制作的 Windows 托盘应用。插入设备时，桌面角落会滑入一张设备卡片，显示缓慢旋转的机身模型。

![DawnCue 浅色设备卡片](docs/connection-card.png) ![DawnCue 深色设备卡片](docs/dark-card.png)

## v1.2.0 更新

- 新增刷机模式连接提示。卡片保留「破晓二式」标题，机身上显示黄底黑边的扳手警示牌，底部显示「已连接 - 诊断模式」。
- 修复首次弹窗时模型可能显示成黑块的问题。弹窗先显示刻字面，帧解码完成后再开始旋转。

![DawnCue 诊断模式设备卡片](docs/diagnostic-card.png)

## v1.1.0 更新

- 卡片和模型动画跟随 Windows 的应用浅色或深色设置，卡片打开时也可切换。
- 点击卡片可取消自动收起，点击右上角 **×** 关闭。
- 略微加深机身侧面刻字，弹窗动画、网页预览和 GLB 模型均已更新。

## 使用

1. 从 [DawnCue v1.2.0 发布页](https://github.com/kc0ver/DawnCue/releases/tag/v1.2.0) 下载 `DawnCue-v1.2.0-windows-x64.zip`，解压到固定目录。
2. 双击 `DawnConnect.exe`。打开后会出现预览，随后程序留在任务栏托盘。
3. 插入破晓二式即可触发卡片。如果设备在程序启动前已经接好，可以重新插入一次，或右键托盘图标选择 **弹窗预览**。

托盘菜单可切换到任意屏幕角落、开启 **登录时自动启动** 或退出程序。连接提示默认约 10 秒后收起，托盘预览停留更久，可以看完模型的整圈旋转。

运行时，`DawnConnect.exe` 与免安装包内的 `dawn-turntable*` 动画资源应保存在同一目录。

## 支持范围

- 普通模式使用 USB 硬件 ID `VID_35D8&PID_011D`，刷机模式使用 `VID_0666&PID_0888`。DawnCue 通过 Windows 枚举设备识别模式。
- 卡片沿所选的屏幕边缘缓入缓出。旋转从刻字面开始，使用 18 秒预渲染动画。首批画面准备好之前，卡片会持续显示刻字面。
- 作品为独立项目。水月雨和 MOONDROP 是设备品牌名称。

## 从源码构建

在 Windows 上，用 PowerShell 进入本仓库目录。构建脚本使用系统的 .NET Framework C# 编译器。

```powershell
& '.\设备弹窗\Build.ps1' -OutputDirectory (Join-Path $PWD 'out')
Copy-Item -Path '.\设备弹窗\dawn-turntable*' -Destination '.\out'
& '.\out\DawnConnect.exe'
```

## 模型和动画

浏览器打开 [3D 预览](破晓2_3D预览.html)，可以查看机身、USB-C 短线和连接状态。仓库包含 [机身 GLB](dawnpro2_realistic.glb) 和 [C2C 线材 GLB](dawnpro2_c2c.glb)。模型的轮廓和外观根据公开尺寸及照片还原，局部倒角、孔深和线材尺寸为估算。

设备卡片的浅色和深色帧序列及首帧图已经随源码提供，普通构建可直接使用。要重新渲染动画，可用 Microsoft Edge、Node.js 22 或更高版本，以及安装了 Pillow 和 NumPy 的 Python 环境。

```powershell
node '.\设备弹窗\render-turntable.cjs'
python '.\设备弹窗\pack-turntable.py'
```
