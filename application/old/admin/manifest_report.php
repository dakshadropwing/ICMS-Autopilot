<?php
 include("session_making.php");
include('../connection.php');
?>

<script language="JavaScript" src="calendar_eu.js"></script>
<link rel="stylesheet" href="calendar.css" />
<script language="javascript" src="showcalendar.js"></script>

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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Manifest Reports</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br/><form id="form1" name="form1" method="post" action="manifest_rep_print.php">
          <table width="300" border="0" cellspacing="0" cellpadding="0">

            <tr>
              <td width="123" height="30" align="left" valign="middle" class="formtxt">Vendorr Name</td>
              <td width="177" height="30" align="left" valign="middle"><label>
              <select name="vnam" id="vnam">
                <option value="">-[select]-</option>
                <?php
												$qry3="select * from t_vendor_details";
												$sql3=mysql_query($qry3);
												while($rows3=mysql_fetch_array($sql3))
												{
												$name=$rows3['f_vendor'];
												$id=$rows3['f_vendor_id'];
												echo "<option value='$id'>$name</option>";												
                                            } ?>
              </select>
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">Manifest No</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="awbno" type="text" id="awbno" size="15">
              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">From Date</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="fromdat" type="text" id="fromdat" size="15" />
                <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'fromdat'
                                 });
                                 </script>

              </label></td>
            </tr>
            <tr>
              <td height="30" align="left" valign="middle" class="formtxt">To Date</td>
              <td height="30" align="left" valign="middle"><label>
                <input name="todat" type="text" id="todat" size="15" />
					<script language="JavaScript" type="text/javascript">                    
                    new tcal ({                    
                    // form name                    
                    'formname': 'form1',                    
                    // input name                    
                    'controlname': 'todat'                    
                    });          
                                   
                    </script>

              </label></td>
            </tr>
            <tr>
              <td height="30" colspan="2" align="center" valign="middle" class="formtxt"><label>
                <input type="submit" name="mani_submit" id="mani_submit" value="Search" />
              </label></td>
              </tr>
          </table>
          <br />
          <br />
        </form>          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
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
