#!/bin/bash
# Windows 用户请运行同目录下的 enable_git_hooks.cmd

git config core.hooksPath git-hooks
chmod +x ./git-hooks/*
echo "✅ Git 钩子配置完成！已默认启用 git-hooks 目录下的钩子"
