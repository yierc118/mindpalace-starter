import Anthropic from '@anthropic-ai/sdk'
import { readFile } from 'fs/promises'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function structureWithHaiku(prompt: string, content: string): Promise<string> {
  const message = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 4096,
    messages: [{
      role: 'user',
      content: `${prompt}\n\n---\n\n${content}`
    }]
  })

  const textBlock = message.content.find(block => block.type === 'text')
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('Haiku returned no text content')
  }
  return textBlock.text
}

export async function structureWithSonnet(prompt: string, content: string): Promise<string> {
  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 8192,
    messages: [{
      role: 'user',
      content: `${prompt}\n\n---\n\n${content}`
    }]
  })

  const textBlock = message.content.find(block => block.type === 'text')
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('Sonnet returned no text content')
  }
  return textBlock.text
}

export async function describeImageWithHaiku(imagePath: string, prompt: string): Promise<string> {
  const imageBuffer = await readFile(imagePath)
  const base64 = imageBuffer.toString('base64')
  const extension = imagePath.split('.').pop()?.toLowerCase() ?? 'png'
  const mediaType = extension === 'jpg' || extension === 'jpeg'
    ? 'image/jpeg'
    : extension === 'gif'
    ? 'image/gif'
    : extension === 'webp'
    ? 'image/webp'
    : 'image/png'

  const message = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 2048,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
        { type: 'text', text: prompt }
      ]
    }]
  })

  const textBlock = message.content.find(block => block.type === 'text')
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('Haiku vision returned no text content')
  }
  return textBlock.text
}
