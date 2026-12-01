import { CC0Mesh } from '../geometry/CC0Mesh'

const modelUrl = '/models/cc0/daybed.glb'

export default function Daybed() { return <CC0Mesh url={modelUrl} maxSize={2.9} rotation={[0,-0.36,0]} position={[0,-0.12,0]} /> }
