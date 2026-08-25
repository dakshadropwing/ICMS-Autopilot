<?php
include("session_making.php");
 include('awb_entry_action.php');
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script type="text/javascript" language="javascript">
 var rowcountt=2;
function sweitaddfn()
{		
	
	var newRow=document.getElementById("emt").insertRow(rowcountt);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(rowcountt);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<input type='text' size='25' name='awb_"+rowcountt+"'>";
	
	document.form1.addrow.value=rowcountt;
	rowcountt++;
	
}
</script>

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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">AWB Entry</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="" onSubmit="return check();">
                       <table width="400" height="170" border="0" cellpadding="0" cellspacing="0" bgcolor="#F4F4F4">
                       	 <tr><td>&nbsp;</td></tr>
                         <tr>
                           <td height="30" align="left" valign="middle"  class="formtxt">&nbsp;</td>
                           <td align="left" valign="middle"  class="formtxt">Company Name</td>
                           <td height="30" align="left" valign="middle" ><select name="scompany" id="scompany">
                             <option value="-[select]-" selected>-[select]-</option>
                             <?php
												$qr="select * from t_cust_details";
												$sq=mysql_query($qr);
												while($ro=mysql_fetch_array($sq))
												{
												$namee=$ro['f_comp_name'];
												$idd=$ro['f_cust_id'];
												echo "<option value='$idd'>$namee</option>";												
                                            } ?>
                           </select></td>
                         </tr>
                         <tr>
                           <td width="57" height="30" align="left" valign="middle"  class="formtxt"><label></label></td>
                           <td width="119" align="left" valign="middle"  class="formtxt">Vendor Name</td>
                           <td width="160" height="30" align="left" valign="middle" >
						   <select name="vname" id="vname">
                             <option value="0" selected="selected">-[select]-</option>
                             <?php
												$qry="select * from t_vendor_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$name=$rows['f_vendor'];
												$id=$rows['f_vendor_id'];
												echo "<option value='$id'>$name</option>";
												}
                                            ?>
                           </select>						   </td>
                         </tr>
                         <tr>
                           <td height="20" colspan="3" align="left" valign="middle"  class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="20" colspan="3" align="center" valign="middle"  class="formtxt"><table width="75%" border="0" cellpadding="0" cellspacing="0" id="emt">
                             <tr>
                               <td width="55" height="30" class="tttxp">Sl no </td>
                               <td class="tttxp">Awb No</td>
                             </tr>
                             <tr>
                               <td height="27" align="center" valign="middle">1</td>
                               <td width="165" height="27" align="right" valign="middle"><input name="awb_1" type="text" id="awb_1" size="25"></td>
                               <td width="17" height="27" align="right" valign="middle">
							   <input type="hidden" name="addrow" id="addrow" value="1">                               </td>
                            
                           <td width="43" height="20" colspan="3" align="right" valign="middle"  class="formtxt">
						   <input name="addval" type="button" id="addval" value="Add" onClick="sweitaddfn()"></td>
                         </tr>
                           </table></td>
                         </tr>
                         
                         <tr>
                           <td height="20" colspan="3" align="left" valign="middle"  class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" colspan="3" align="center" valign="middle"  class="formtxt">
						   <input type="submit" name="awb_submit" id="awb_submit" value="Submit" /></td>
                         </tr>
              </table>
            </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $r;?></td>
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
