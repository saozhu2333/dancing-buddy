---
name: rhythm-song-clip
description: Analyze an uploaded audio file, cut a beat-stable MP3 excerpt for 舞动的老铁, and report the integer BPM and first-beat offset in milliseconds relative to the exported clip. Use for audio preparation and upload settings for the rhythm game.
---

# 音游歌曲裁剪

1. 找到用户上传的本地音频文件。默认选择踩点稳定的连续 60 秒。原曲不足 60 秒时保留可用时长。用户指定长度时使用 `--seconds`。
2. 运行 [裁剪脚本](scripts/clip.mjs)。需要 Node.js 22+ 和带有 `libmp3lame` 的 FFmpeg。脚本按 `--ffmpeg`、`FFMPEG_PATH`、系统 PATH 的顺序选用 FFmpeg。已有本机安装时可直接传可执行文件的完整路径。

   ```powershell
   node "skill/rhythm-song-clip/scripts/clip.mjs" "C:/path/原音频.mp3" "D:/path/歌曲-60秒.mp3" --ffmpeg "C:/path/ffmpeg.exe"
   ```

   输出路径由任务决定，文件名用易识别的歌名。脚本拒绝覆盖已有文件，完成后会重新解码片段并核对时长。
3. 用脚本 JSON 的 `bpm` 和 `firstBeatOffsetMs` 回答用户在「音乐 → 添加音乐」中应填写的值，同时提供 MP3 文件链接和原曲截取范围。偏移的单位是毫秒，起点是**导出片段的 0 秒**。填写的 BPM 必须是 40–260 的整数。
4. 若 `confidence` 为 `review`，把给出的节拍参数标为估计值，提示试听核对开头强拍和后半段的踩点。有明显速度漂移时，可针对用户意图再选节拍更稳定的段落。保持原音频不变，只有用户明确要求时才向游戏曲库上传或发布。
