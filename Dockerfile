# 知图 · 本地学习台（零 npm 依赖，单阶段镜像）
FROM node:22-alpine

# 时区：让「今日答题 / 连续学习天数」按北京时间切日
RUN apk add --no-cache tzdata \
 && cp /usr/share/zoneinfo/Asia/Shanghai /etc/localtime \
 && echo "Asia/Shanghai" > /etc/timezone

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    ZHITU_STATE=/app/state \
    TZ=Asia/Shanghai

WORKDIR /app

# 只拷贝运行所需内容（数据约 22MB，前端与服务端均为纯文本源码）
COPY package.json ./
COPY server ./server
COPY public ./public
COPY data ./data

# 学习档案写入 /app/state（由数据卷挂载），提前建好并交给 node 用户
RUN mkdir -p /app/state && chown -R node:node /app

USER node
EXPOSE 8080
VOLUME ["/app/state"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health',function(r){process.exit(r.statusCode===200?0:1)}).on('error',function(){process.exit(1)})"

CMD ["node", "server/index.js"]
