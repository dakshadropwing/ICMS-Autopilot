<?php

include("session_making.php");
 include("customer_action.php");	

 $uid=$_REQUEST['id'];
 
 $qu="select * from t_cust_details where f_cust_id='$uid'";
$sq=mysql_query($qu);
$ro=mysql_fetch_array($sq);

 $cname=$ro['f_cust_name'];
 $comp=$ro['f_comp_name'];
 $addre=$ro['f_address'];
 $ph=$ro['f_phone'];
 $mail=$ro['f_mail'];
 $agre=$ro['f_agree_date'];
 $vfrom=$ro['f_valid_from'];
 $vupto=$ro['f_valid_upto'];

?>
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>

<link rel="stylesheet" href="calendar.css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />


<body>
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Customer Details Modify</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="">
                       <table width="550" height="331" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td align="left" valign="middle" class="formtxt">&nbsp;</td>
                           <td align="right" valign="middle"><a href="admin_weight_details.php?pid=<?php echo $uid;?>" class="gr">Agreement</a></td>
                         </tr>
                         <tr>
                           <td width="189" align="left" valign="middle" class="formtxt">Customer Name</td>
                           <td width="361" align="left" valign="middle"><label>
                             <input name="cuname1" type="text" id="cuname1" value="<?php echo $cname;?>" size="15"/>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Company Name</td>
                           <td align="left" valign="middle"><label>
                             <input name="coname1" type="text" id="coname1" value="<?php echo $comp;?>" size="15"/>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Address</td>
                           <td align="left" valign="middle"><label>
                           <textarea name="addr1" cols="30" rows="4" id="addr1"><?php echo $addre;?></textarea>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Phone</td>
                           <td align="left" valign="middle"><label>
                             <input name="pho1" type="text" id="pho1" value="<?php echo $ph;?>" size="15"/>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">E-Mail</td>
                           <td align="left" valign="middle"><label>
                             <input name="email1" type="text" id="email1" value="<?php echo $mail;?>" size="15"/>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Agreement Date</td>
                           <td align="left" valign="middle"><label>
                             <input name="agree1" type="text" id="agree1" value="<?php echo $agre;?>" size="15"/>
                             <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({
                                
                                // form name
                                
                                'formname': 'form1',
                                
                                // input name
                                
                                'controlname': 'agree1'
                                
                                });



</script>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Valid From</td>
                           <td align="left" valign="middle"><label>
                             <input name="vfrom1" type="text" id="vfrom1" value="<?php echo $vfrom;?>" size="15"/>
                             <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({
                                
                                // form name
                                
                                'formname': 'form1',
                                
                                // input name
                                
                                'controlname': 'vfrom1'
                                
                                });



</script>
                           </label></td>
                         </tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Valid Upto</td>
                           <td align="left" valign="middle"><label>
                             <input name="vupto1" type="text" id="vupto1" value="<?php echo $vupto;?>" size="15"/>
                             <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({
                                
                                // form name
                                
                                'formname': 'form1',
                                
                                // input name
                                
                                'controlname': 'vupto1'
                                
                                });



</script>
                           </label></td>
                         </tr>
                         <tr>
                           <td colspan="2" align="center" valign="middle"><label>
                             <input type="submit" name="cus_modify" id="cus_modify" value="Submit" />
                           </label></td>
                         </tr>
                       </table>
            </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result1;?></td>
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
