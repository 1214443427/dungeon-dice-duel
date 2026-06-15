import type { Request, Response } from "express"
import { createNewUser, findExistingUserByUsername } from "../db/auth.js"
import bcrypt from "bcryptjs"

function regenerate(req: Request<unknown, unknown, unknown>): Promise<void> {
    return new Promise((resolve, reject) =>
        req.session.regenerate(err => (err ? reject(err) : resolve())));
}


export async function registerUser(req: Request<unknown, unknown, 
    {
        username: string,
        password: string,
        name: string
    }
    >, res: Response<{message:string}>){
    const {username, password, name} = req.body
    if(username && password && name){
        const usernameRegex = /^[A-Za-z0-9_-]{1,20}$/
        if(!usernameRegex.test(username)){
            return res.status(400).json({ "message": "Username must be 1–20 characters, using letters, numbers, _ or -." })
        }
        try{
            const hashedPassword = await bcrypt.hash(password, 10)
            const result = createNewUser(username, name, hashedPassword)
            if(result.success){
                await regenerate(req);
                req.session.userId = result.userId
                req.session.isGuest = false;
                return res.status(201).json({ "message": "User registered" })
            }else if (result.message === "Username already in use."){
                return res.status(400).json({"message": "Username already in use." })
            }else{
                return res.status(500).json({ "message": "Registration failed. Please try again." })
            }
        }catch(error){
            res.status(500).json({"message":"Internal Server issue"})
        }
    }else{
        res.status(400).json({ "message": "All fields are required." })
    }
}

export async function loginUser(req: Request<unknown, unknown, 
    {
        username: string,
        password: string,
    }
    >, res: Response<{ "message": string}>){
    const session = req.session
    if(session.userId && !session.isGuest){
        return res.status(400).json({ "message": "Already logged in" })
    }
    const {username, password} = req.body
    if(username && password){
        try{
            const result = findExistingUserByUsername(username)
            if(result.success){
                const matchingPassword = await bcrypt.compare(password, result.data.password)
                if(matchingPassword){
                    await regenerate(req);
                    // regenerate() replaced req.session with a fresh object — write to
                    // req.session, not the `session` captured before regeneration.
                    req.session.userId = result.data.id
                    req.session.isGuest = false;
                    return res.json({ "message": "Logged in" })
                }else{
                    return res.status(401).json({ "message": "Invalid credentials" })
                }
            }else{
                if(result.message === "Username not found"){
                    return res.status(401).json({ "message": "Invalid credentials" })
                }else{
                    return res.status(500).json({ "message": "Login failed. Please try again." })
                }
            }
        }catch(error){
            return res.status(500).json({"message": "Internal Server Issue"})
        }
    }
    return res.status(400).json({ "message": "All fields are required" })
}

export function logoutUser(req: Request, res: Response) {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                message: "Failed to logout"
            })
        }
        res.clearCookie('ddd.sid');
        return res.json({message: "Logged out"})
    })
}

