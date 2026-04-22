const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const path = require('path');
require('dotenv').config();

const app = express();

// 启用详细日志 - 关键！
app.use((req, res, next) => {
  console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url}`);
  next();
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// 检查环境变量
console.log('检查环境变量...');
if (!process.env.EMAIL_PASS) {
  console.error('❌ 错误：未设置 EMAIL_PASS 环境变量');
  process.exit(1);
}
console.log('✅ 环境变量已设置');

// 邮件发送器 - 添加超时设置
const transporter = nodemailer.createTransport({
  host: 'smtp.qq.com',
  port: 465,
  secure: true,
  auth: {
    user: '3897855794@qq.com',
    pass: process.env.EMAIL_PASS
  },
  pool: true,
  maxConnections: 5,
  connectionTimeout: 10000,  // 10秒超时
  greetingTimeout: 10000,
  socketTimeout: 10000
});

// 验证邮件配置
transporter.verify(function(error, success) {
  if (error) {
    console.error('❌ 邮件配置失败：', error.message);
  } else {
    console.log('✅ 邮件服务器连接成功');
  }
});

// 根路由
app.get('/', (req, res) => {
  console.log('访问首页');
  res.sendFile(path.join(__dirname, 'meeting.html'));
});

// 关键：发送邮件接口 - 带详细日志
app.post('/api/send', async (req, res) => {
  console.log('\n========== 收到发送邮件请求 ==========');
  console.log('请求体:', JSON.stringify(req.body, null, 2));
  
  try {
    const { userListText, drawCount, meetingTitle, meetingTime, meetingPlace, remindBefore } = req.body;

    if (!userListText || !drawCount) {
      console.log('❌ 参数错误');
      return res.json({ success: false, msg: '请填写名单和抽取人数' });
    }

    console.log('开始解析名单...');
    const users = userListText.split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        const [name, email] = line.split(',');
        return { name: name?.trim(), email: email?.trim() };
      })
      .filter(u => u.name && u.email);

    console.log(`解析到 ${users.length} 个用户`);

    // 随机抽取
    const tmp = [...users];
    const selected = [];
    const n = Math.min(parseInt(drawCount), tmp.length);
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(Math.random() * tmp.length);
      selected.push(tmp[idx]);
      tmp.splice(idx, 1);
    }
    console.log(`抽取了 ${selected.length} 人`);

    // 构建邮件内容
    const title = meetingTitle || '会议通知';
    const time = meetingTime ? meetingTime.replace('T', ' ') : '未设置';
    const place = meetingPlace || '未设置';
    const before = remindBefore || '15分钟';

    const content = `尊敬的${selected.map(u => u.name).join('、')}：\n\n您好！诚邀您参加本次会议。\n\n📋 会议主题：${title}\n⏰ 会议时间：${time}\n📍 会议地点：${place}\n⏰ 提醒：请提前${before}分钟到场签到。\n\n如有变动请提前告知，谢谢！\n\n—— 会议通知系统`;

    console.log('\n开始批量发送邮件...');
    const results = [];
    
    for (let i = 0; i < selected.length; i++) {
      const user = selected[i];
      console.log(`\n[${i+1}/${selected.length}] 发送给 ${user.name}...`);
      
      try {
        await transporter.sendMail({
          from: `"会议通知" <3897855794@qq.com>`,
          to: user.email,
          subject: `【会议通知】${title}`,
          text: content,
          html: content.replace(/\n/g, '<br>')
        });
        
        results.push({ name: user.name, email: user.email, status: 'success' });
        console.log(`  ✅ 成功`);
        
      } catch (err) {
        console.log(`  ❌ 失败: ${err.message}`);
        results.push({ name: user.name, email: user.email, status: 'failed', error: err.message });
      }
    }

    const successCount = results.filter(r => r.status === 'success').length;
    console.log(`\n========== 发送完成：成功 ${successCount}/${selected.length} ==========\n`);

    res.json({
      success: true,
      count: successCount,
      total: selected.length,
      results: results
    });

  } catch (err) {
    console.error('\n❌ 服务器错误:', err);
    res.json({ success: false, msg: '服务器错误：' + err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✅ 服务已启动：http://localhost:${PORT}`);
  console.log('等待请求...\n');
});