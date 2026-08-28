Title: Quick Start - GMI Cloud Documentation

Description: Get up and running with GMI Cloud in three steps.

Source: https://docs.gmicloud.ai/quickstart

---


## Documentation Index
Fetch the complete documentation index at: [/llms.txt](https://docs.gmicloud.ai/llms.txt)
Use this file to discover all available pages before exploring further.
[Skip to main content](https://docs.gmicloud.ai/quickstart#content-area)
[GMI Cloud Documentation home page](https://docs.gmicloud.ai/)
- [Discord](https://discord.gg/TkBT7r2D97)
- [GitHub](https://github.com/GMISWE)
- [Support](https://www.gmicloud.ai/contact#sales)
- [Open Console](https://console.gmicloud.ai/)
- [Open Console](https://console.gmicloud.ai/)
[Discord](https://discord.gg/TkBT7r2D97)
[GitHub](https://github.com/GMISWE)
[Support](https://www.gmicloud.ai/contact#sales)
[Open Console](https://console.gmicloud.ai/)
[Open Console](https://console.gmicloud.ai/)
[Get Started](https://docs.gmicloud.ai/)
[Inference](https://docs.gmicloud.ai/inference-engine/ie-intro)
[GPU Compute](https://docs.gmicloud.ai/cluster-engine)
[API Reference](https://docs.gmicloud.ai/api-reference/introduction)
[GMI Studio](https://docs.gmicloud.ai/gmi-studio/gmi-studio-user-manual/introduction)
[GMI AgentBox](https://docs.gmicloud.ai/agentbox-marketplace/overview)
[Guides](https://docs.gmicloud.ai/guides-overview)

### Getting Started
- [Welcome to GMI Cloud](https://docs.gmicloud.ai/)
- [Quick Start](https://docs.gmicloud.ai/quickstart)
[Welcome to GMI Cloud](https://docs.gmicloud.ai/)
[Quick Start](https://docs.gmicloud.ai/quickstart)

## On this page
- [Go deeper](https://docs.gmicloud.ai/quickstart#go-deeper)
[Go deeper](https://docs.gmicloud.ai/quickstart#go-deeper)

# Quick Start
Get up and running with GMI Cloud in three steps.
Create an account and get your API key
[GMI Cloud Console](https://console.gmicloud.ai)
Make your first inference call

```
from openai import OpenAI client = OpenAI( base_url="https://api.gmi-serving.com/v1", api_key="YOUR_GMI_API_KEY", ) response = client.chat.completions.create( model="meta-llama/Llama-3.3-70B-Instruct", messages=[{"role": "user", "content": "Hello, what can you do?"}], ) print(response.choices[0].message.content)
```


```
from openai import OpenAI client = OpenAI( base_url="https://api.gmi-serving.com/v1", api_key="YOUR_GMI_API_KEY", ) response = client.chat.completions.create( model="meta-llama/Llama-3.3-70B-Instruct", messages=[{"role": "user", "content": "Hello, what can you do?"}], ) print(response.choices[0].message.content)
```


```
curl https://api.gmi-serving.com/v1/chat/completions \ -H "Authorization: Bearer YOUR_GMI_API_KEY" \ -H "Content-Type: application/json" \ -d '{ "model": "meta-llama/Llama-3.3-70B-Instruct", "messages": [{"role": "user", "content": "Hello, what can you do?"}] }'
```


```
curl https://api.gmi-serving.com/v1/chat/completions \ -H "Authorization: Bearer YOUR_GMI_API_KEY" \ -H "Content-Type: application/json" \ -d '{ "model": "meta-llama/Llama-3.3-70B-Instruct", "messages": [{"role": "user", "content": "Hello, what can you do?"}] }'
```

Explore what's next
- [Browse the model catalog](https://docs.gmicloud.ai/model-quickstarts/text/overview) — text, image, video, and audio models
- [Set up a dedicated endpoint](https://docs.gmicloud.ai/inference-engine/ie-intro) — reserve capacity for production
- [Provision GPU compute](https://docs.gmicloud.ai/cluster-engine) — managed clusters and bare-metal for training
[Browse the model catalog](https://docs.gmicloud.ai/model-quickstarts/text/overview)
[Set up a dedicated endpoint](https://docs.gmicloud.ai/inference-engine/ie-intro)
[Provision GPU compute](https://docs.gmicloud.ai/cluster-engine)

## [​](https://docs.gmicloud.ai/quickstart#go-deeper)Go deeper
[​](https://docs.gmicloud.ai/quickstart#go-deeper)

## Browse models

## Dedicated endpoints

## GPU Compute

## GMI Studio

## API Reference

## Agent Frameworks
[Welcome to GMI Cloud](https://docs.gmicloud.ai/)
[discord](https://discord.gg/TkBT7r2D97)
[x](https://x.com/gmi_cloud)
[github](https://github.com/GMISWE)
[linkedin](https://www.linkedin.com/company/gmi-cloud-ai)
[youtube](https://www.youtube.com/@GMICloud)
[Powered byThis documentation is built and hosted on Mintlify, a developer documentation platform](https://www.mintlify.com?utm_campaign=poweredBy&utm_medium=referral&utm_source=gmicloud)

