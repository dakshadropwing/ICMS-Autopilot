<?php

 include("session_making.php");
 include('registration_action.php');
 
 $uid=$_REQUEST['id'];
 
 $qu="select * from t_registration where f_reg_id='$uid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);

 $stid=$ro['f_staff_id'];
 $stname=$ro['f_staff_name'];
 $mail=$ro['f_mail'];
 $uname=$ro['f_uname'];
 $pass=$ro['f_pass'];
 $dest=$ro['f_destination'];
 $status=$ro['f_status'];


?>
<script language="javascript">
function first()
{
var utyp_val=document.getElementById('utp').value; 
document.getElementById('dest1').value=utyp_val;
}

</script>

<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />


<body onLoad="first()">
<input type="hidden" name="utp" id="utp" value="<?php echo $dest;  ?>" />
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Staff Registration Modify</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="">
                       <p>&nbsp;</p>
                         <table width="422" height="257" border="0" cellpadding="0" cellspacing="0">
                           <tr>
                             <td width="189" align="left" valign="middle" class="formtxt">Emp Id</td>
                             <td width="310" align="left" valign="middle"><label>
                               <input name="eid1" type="text" id="eid1" value="<?php echo $stid;?>" size="15"/>
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Staff Name</td>
                             <td align="left" valign="middle"><label>
                               <input name="staffname1" type="text" id="staffname1" value="<?php echo $stname;?>" size="15"/>
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Mail</td>
                             <td align="left" valign="middle"><label>
                               <input name="email1" type="text" id="email1" value="<?php echo $mail;?>" size="15"/>
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">User Name</td>
                             <td align="left" valign="middle"><label>
                               <input name="uname1" type="text" id="uname1" value="<?php echo $uname;?>" size="15"/>
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Password</td>
                             <td align="left" valign="middle"><label>
                               <input name="pass1" type="password" id="pass1" value="<?php echo $pass;?>" size="15"/>
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Retype Password</td>
                             <td align="left" valign="middle"><label>
                               <input name="repass1" type="password" id="repass1" value="<?php echo $pass;?>" size="15"/>
                             </label></td>
                           </tr>
                           <tr>
                             <td align="left" valign="middle" class="formtxt">Designation</td>
                             <td align="left" valign="middle"><label>
                               <select name="dest1" id="dest1">
                                 <option value="0" selected="selected">-[select]-</option>
                                 <option value="Admin">Admin</option>
                                 <option value="Staff">Staff</option>
                                                                                             </select>
                             <br />
                             </label></td>
                           </tr>
                           <tr>
                             <td colspan="2" align="center" valign="middle" class="formtxt"><label>
                               <input type="submit" name="modify_submit" id="modify_submit" value="Submit" />
                             </label></td>
                           </tr>
                         </table>
                       <p>&nbsp;</p>
              <p>&nbsp;</p>
                       </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result2;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
