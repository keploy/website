// app/api/createFileStructure/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { Directory } from '@/components/atg/Editor/utils/file-manager';
import { createFileStructure } from '@/components/atg/Editor/utils/File-Structure';
import { join } from 'path';
import { existsSync } from 'fs';

interface ErrorResponse {
  message: string;
}

const pathsMap: { [key: string]: string } = {
  Golang: 'components/atg/demo-projects/projects/goapp',
  Javascript: 'components/atg/demo-projects/projects/javaScript',
  Python: 'components/atg/demo-projects/projects/python',
  // Add more paths as needed
};

export async function GET(
  req: NextRequest
): Promise<NextResponse<Directory | ErrorResponse>> {
  const url = new URL(req.url);
  const projectKey = url.searchParams.get('project');
    
  if (!projectKey || !pathsMap[projectKey]) {
    return NextResponse.json({ message: 'Invalid or missing project key' }, { status: 400 });
  }

  const projectPath = join(process.cwd(), pathsMap[projectKey]);

  try {
    if (!existsSync(projectPath)) {
      return NextResponse.json({ message: 'Project not available' }, { status: 404 });
    }

    const rootDir = createFileStructure(projectPath);
    return NextResponse.json(rootDir);
  } catch (error) {
    console.error('Error in createFileStructure:', error);
    return NextResponse.json({ message: 'Unable to create project structure' }, { status: 500 });
  }
}
